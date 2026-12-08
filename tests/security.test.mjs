import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  escapeHtml,
  sanitizeText,
  sanitizeImageUrl,
  maskPhoneNumber,
  constantTimeEqual,
  generateSecureGatePin,
  validateMinimumAge,
  isAuthorizedListingOwnerForUser,
  canUserCancelBooking,
  canUserCheckInBooking
} from "../src/utils/security.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const USER_A = { id: "user-a-1111", email: "alice@example.com", role: "owner" };
const USER_B = { id: "user-b-2222", email: "bob@example.com", role: "driver" };
const ADMIN_USER = { id: "admin-0000", email: "admin@example.com", role: "admin" };

const LISTING_OWNED_BY_A = {
  id: "listing-uuid-1",
  host_id: USER_A.id,
  user_id: USER_A.id,
  title: "Bandra Covered Garage"
};

const BOOKING_BY_B_ON_A_CONFIRMED = {
  id: "booking-uuid-1",
  userId: USER_B.id,
  userEmail: USER_B.email,
  listingId: LISTING_OWNED_BY_A.id,
  spotId: LISTING_OWNED_BY_A.id,
  status: "confirmed"
};

const BOOKING_BY_B_CHECKED_IN = {
  ...BOOKING_BY_B_ON_A_CONFIRMED,
  id: "booking-uuid-2",
  status: "checked_in"
};

test("Authorization / IDOR: listing ownership blocks cross-user and anonymous mutations", () => {
  assert.equal(isAuthorizedListingOwnerForUser(LISTING_OWNED_BY_A, USER_A), true);
  assert.equal(isAuthorizedListingOwnerForUser(LISTING_OWNED_BY_A, USER_B), false);
  assert.equal(isAuthorizedListingOwnerForUser(LISTING_OWNED_BY_A, null), false);
  assert.equal(isAuthorizedListingOwnerForUser(LISTING_OWNED_BY_A, {}), false);

  // Spoofed local role must NOT elevate privilege unless allowAdmin is true
  const spoofedAdmin = { id: USER_B.id, email: USER_B.email, role: "admin" };
  assert.equal(isAuthorizedListingOwnerForUser(LISTING_OWNED_BY_A, spoofedAdmin, { allowAdmin: false }), false);
  assert.equal(isAuthorizedListingOwnerForUser(LISTING_OWNED_BY_A, ADMIN_USER, { allowAdmin: true }), true);
});

test("Authorization / IDOR: booking cancellation strictly scopes owner/booker and blocks checked-in edits", () => {
  const randomUserC = { id: "user-c-3333", email: "mallory@example.com", role: "driver" };

  assert.equal(canUserCancelBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, USER_B), true);
  assert.equal(canUserCancelBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, USER_A), true);
  assert.equal(canUserCancelBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, randomUserC), false);
  assert.equal(canUserCancelBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, null), false);

  // Checked-in bookings cannot be cancelled even by the booker or host
  assert.equal(canUserCancelBooking(BOOKING_BY_B_CHECKED_IN, LISTING_OWNED_BY_A, USER_B), false);
  assert.equal(canUserCancelBooking(BOOKING_BY_B_CHECKED_IN, LISTING_OWNED_BY_A, USER_A), false);

  // Email spoofing cannot bypass userId check when userId is present
  const attackerWithVictimsEmail = { id: "user-c-3333", email: USER_B.email, role: "driver" };
  assert.equal(canUserCancelBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, attackerWithVictimsEmail), false);
});

test("Authorization / IDOR: Gate PIN check-in allows only host or verified admin even if listing record is absent", () => {
  assert.equal(canUserCheckInBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, USER_A), true);
  assert.equal(canUserCheckInBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, USER_B), false);
  assert.equal(canUserCheckInBooking(BOOKING_BY_B_ON_A_CONFIRMED, LISTING_OWNED_BY_A, null), false);

  // Missing parentListing must fail closed rather than silently allowing the driver
  assert.equal(canUserCheckInBooking(BOOKING_BY_B_ON_A_CONFIRMED, null, USER_B), false);

  // Negative control check: removing the host check would cause unauthorized USER_B check-in to succeed
  const brokenNoAuthCheckIn = () => true;
  assert.notEqual(
    brokenNoAuthCheckIn(BOOKING_BY_B_ON_A_CONFIRMED, null, USER_B),
    canUserCheckInBooking(BOOKING_BY_B_ON_A_CONFIRMED, null, USER_B)
  );
});

test("Privacy & Cryptography: phone masking, constant-time equality, CSPRNG PIN, and URL/XSS hardening", () => {
  const masked = maskPhoneNumber("+91 98200 12345");
  assert.equal(masked.includes("12345"), false);
  assert.equal(masked.includes("•"), true);

  assert.equal(constantTimeEqual("abc123", "abc123"), true);
  assert.equal(constantTimeEqual("abc123", "abc124"), false);
  assert.equal(constantTimeEqual("abc", "abcd"), false);

  for (let i = 0; i < 50; i += 1) {
    const pin = generateSecureGatePin();
    assert.match(pin, /^[1-9]\d{3}$/);
  }

  // Protocol-relative and javascript: URLs must be rejected
  assert.equal(sanitizeImageUrl("//evil.example/payload.png", "https://fallback.example/default.png"), "https://fallback.example/default.png");
  assert.equal(sanitizeImageUrl("javascript:alert(1)", "https://fallback.example/default.png"), "https://fallback.example/default.png");
  assert.equal(sanitizeImageUrl("https://images.unsplash.com/photo-1"), "https://images.unsplash.com/photo-1");

  const escaped = escapeHtml(`<img src=x onerror="alert(1)">`);
  assert.equal(escaped.includes("<"), false);
  assert.equal(escaped.includes(">"), false);
  assert.equal(sanitizeText("hello<script>alert(1)</script>"), "helloscriptalert(1)/script");
});

test("Repository Hygiene & Regression: Supabase client removed, apiClient uses Bearer JWT, and no leaked secrets", () => {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));
  assert.equal(Boolean(pkgJson.dependencies?.["@supabase/supabase-js"]), false, "@supabase/supabase-js must be removed");

  for (const rel of [
    "src/lib/supabase.js",
    "src/services/authService.js",
    "src/services/supabaseDataService.js"
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT_DIR, rel)), false, `${rel} must be deleted after Worker migration`);
  }

  const apiClientSrc = fs.readFileSync(path.join(ROOT_DIR, "src", "services", "apiClient.js"), "utf8");
  assert.equal(apiClientSrc.includes("deriveGatePinFromId"), false, "Predictable PIN derivation must not exist");
  assert.equal(apiClientSrc.includes("parkit_token"), true, "apiClient must read Bearer token from parkit_token");
  assert.equal(apiClientSrc.includes("Bearer "), true, "apiClient must attach Authorization Bearer header");

  const authCtxSrc = fs.readFileSync(path.join(ROOT_DIR, "src", "context", "AuthContext.jsx"), "utf8");
  assert.equal(authCtxSrc.includes("err?.status === 401"), true, "AuthContext must clear token strictly on 401");

  for (const sqlFile of ["schema.sql", "security_hardening.sql"]) {
    const sqlSrc = fs.readFileSync(path.join(ROOT_DIR, "supabase", sqlFile), "utf8");
    const roleFnMatch = sqlSrc.match(/create or replace function public\.prevent_profile_role_escalation[\s\S]*?\$\$;/i);
    assert.ok(roleFnMatch, `${sqlFile} must define prevent_profile_role_escalation()`);
    assert.equal(
      /security\s+definer/i.test(roleFnMatch[0]),
      false,
      `${sqlFile}: prevent_profile_role_escalation() must remain SECURITY INVOKER so current_user is not shadowed`
    );
  }

  const rootEnvPath = path.join(ROOT_DIR, ".env");
  if (fs.existsSync(rootEnvPath)) {
    const rootEnv = fs.readFileSync(rootEnvPath, "utf8");
    assert.equal(/^\s*SUPABASE_SECRET_KEY\s*=/m.test(rootEnv), false, "Root .env must not hold SUPABASE_SECRET_KEY");
    assert.equal(/sb_secret_/i.test(rootEnv), false, "Root .env must not hold Supabase secret token");
  }

  const distAssetsDir = path.join(ROOT_DIR, "dist", "assets");
  if (fs.existsSync(distAssetsDir)) {
    for (const file of fs.readdirSync(distAssetsDir)) {
      if (file.endsWith(".js")) {
        const js = fs.readFileSync(path.join(distAssetsDir, file), "utf8");
        assert.equal(/sb_secret_[A-Za-z0-9]{8,}/.test(js), false, `Bundled JS ${file} must never contain a live sb_secret token`);
        assert.equal(/atlas_live_[A-Za-z0-9]{8,}/.test(js), false, `Bundled JS ${file} must never contain an atlas_live token`);
      }
    }
  }
});

test("Legal & Compliance: COPPA neutral age-gate validation rejects under-13 and invalid DOB", () => {
  const ref = new Date(Date.UTC(2026, 11, 8)); // 2026-12-08

  // Exact 13th birthday passes
  const exact13 = validateMinimumAge("2013-12-08", 13, ref);
  assert.equal(exact13.valid, true);
  assert.equal(exact13.age, 13);

  // Adult passes
  assert.equal(validateMinimumAge("1995-04-15", 13, ref).valid, true);

  // One day shy of 13 fails with UNDER_MINIMUM_AGE
  const almost13 = validateMinimumAge("2013-12-09", 13, ref);
  assert.equal(almost13.valid, false);
  assert.equal(almost13.code, "UNDER_MINIMUM_AGE");

  // Child fails
  const child = validateMinimumAge("2018-01-10", 13, ref);
  assert.equal(child.valid, false);
  assert.equal(child.code, "UNDER_MINIMUM_AGE");

  // Invalid calendar dates and future dates fail
  assert.equal(validateMinimumAge("2010-02-30", 13, ref).code, "INVALID_DOB");
  assert.equal(validateMinimumAge("2030-01-01", 13, ref).code, "INVALID_DOB");
  assert.equal(validateMinimumAge("", 13, ref).code, "INVALID_DOB");
});

test("Legal & Compliance: fonts self-hosted cleanly, zero Google Fonts external requests, disclosures wired", () => {
  for (const filePath of [
    path.join(ROOT_DIR, "index.html"),
    path.join(ROOT_DIR, "vite.config.js"),
    path.join(ROOT_DIR, "dist", "index.html")
  ]) {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf8");
      assert.equal(/fonts\.googleapis\.com/i.test(content), false, `${filePath} must not reference fonts.googleapis.com`);
      assert.equal(/fonts\.gstatic\.com/i.test(content), false, `${filePath} must not reference fonts.gstatic.com`);
    }
  }

  const distAssetsDir = path.join(ROOT_DIR, "dist", "assets");
  if (fs.existsSync(distAssetsDir)) {
    const woff2Fonts = fs.readdirSync(distAssetsDir).filter((f) => f.includes("plus-jakarta-sans") && f.endsWith(".woff2"));
    assert.ok(woff2Fonts.length >= 6, "Self-hosted plus-jakarta-sans .woff2 font assets must be bundled into dist/assets");
  }

  const bookingSrc = fs.readFileSync(path.join(ROOT_DIR, "src", "components", "BookingModal.jsx"), "utf8");
  assert.equal(/auto-renew/i.test(bookingSrc) && /Cancel Booking/i.test(bookingSrc), true, "BookingModal must show non-auto-renewing terms and cancel steps near CTA");

  const footerSrc = fs.readFileSync(path.join(ROOT_DIR, "src", "components", "Footer.jsx"), "utf8");
  assert.equal(footerSrc.includes("LegalModal") && /DMCA/i.test(footerSrc), true, "Footer must link to interactive Privacy/Terms/DMCA disclosures");
});
