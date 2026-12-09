import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

import app from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8");

function createSqliteD1Binding() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(SCHEMA_SQL);

  const makeStmt = (sql, params = []) => ({
    sql,
    params,
    bind(...bound) {
      return makeStmt(sql, bound);
    },
    async first() {
      const prepared = sqlite.prepare(sql);
      const row = prepared.get(...params);
      return row ?? null;
    },
    async all() {
      const prepared = sqlite.prepare(sql);
      const results = prepared.all(...params);
      return { success: true, results };
    },
    async run() {
      const prepared = sqlite.prepare(sql);
      const info = prepared.run(...params);
      return { success: true, meta: { changes: Number(info.changes || 0) } };
    }
  });

  return {
    sqlite,
    prepare(sql) {
      return makeStmt(sql, []);
    },
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const out = [];
        for (const stmt of statements) {
          if (/^\s*select\b/i.test(stmt.sql)) {
            out.push(await stmt.all());
          } else {
            out.push(await stmt.run());
          }
        }
        sqlite.exec("COMMIT");
        return out;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    }
  };
}

function createR2BucketBinding() {
  const store = new Map();
  return {
    async put(key, value, options = {}) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      store.set(key, {
        body: bytes,
        httpMetadata: options.httpMetadata || {},
        customMetadata: options.customMetadata || {}
      });
    },
    async get(key) {
      return store.get(key) || null;
    }
  };
}

function createTestEnv() {
  return {
    JWT_SECRET: "worker_local_test_jwt_secret_key_not_for_production_1234",
    DB: createSqliteD1Binding(),
    IMAGES: createR2BucketBinding()
  };
}

async function reqJson(env, method, route, { token, body, origin } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (origin) headers.Origin = origin;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await app.fetch(
    new Request(`https://api.parkit.test${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    }),
    env
  );
  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

test("Worker CORS, Fail-Closed Auth, Role Escalation Block & COPPA Age Gate", async () => {
  const env = createTestEnv();

  // Allowed origin gets CORS header; disallowed origin does not
  const allowedCors = await reqJson(env, "GET", "/api/listings", { origin: "https://coderboss1287.github.io" });
  assert.equal(allowedCors.status, 200);
  assert.equal(allowedCors.headers.get("access-control-allow-origin"), "https://coderboss1287.github.io");

  const localCors = await reqJson(env, "GET", "/api/listings", { origin: "http://localhost:5173" });
  assert.equal(localCors.headers.get("access-control-allow-origin"), "http://localhost:5173");

  const deniedCors = await reqJson(env, "GET", "/api/listings", { origin: "https://evil.example" });
  assert.notEqual(deniedCors.headers.get("access-control-allow-origin"), "https://evil.example");
  assert.notEqual(deniedCors.headers.get("access-control-allow-origin"), "*");

  // Underage COPPA rejection
  const underage = await reqJson(env, "POST", "/api/auth/signup", {
    body: {
      email: "kid@example.com",
      password: "Password123!",
      full_name: "Child User",
      birth_date: "2018-06-01"
    }
  });
  assert.equal(underage.status, 403);

  // Admin role escalation attempt is clamped to 'driver'
  const driverSignup = await reqJson(env, "POST", "/api/auth/signup", {
    body: {
      email: "driver@example.com",
      password: "Password123!",
      full_name: "Driver User",
      role: "admin"
    }
  });
  assert.equal(driverSignup.status, 201);
  assert.equal(driverSignup.data.user.role, "driver");
  assert.equal(driverSignup.data.user.password_hash, undefined);
  assert.ok(driverSignup.data.token);

  // Password hash in D1 is salted PBKDF2, never plaintext
  const storedUser = await env.DB.prepare("SELECT password_hash FROM users WHERE email = ?")
    .bind("driver@example.com")
    .first();
  assert.ok(storedUser.password_hash.includes(":"));
  assert.notEqual(storedUser.password_hash, "Password123!");

  // /api/auth/me requires valid bearer token and fails closed if JWT_SECRET removed
  const meOk = await reqJson(env, "GET", "/api/auth/me", { token: driverSignup.data.token });
  assert.equal(meOk.status, 200);
  assert.equal(meOk.data.user.email, "driver@example.com");

  const meBad = await reqJson(env, "GET", "/api/auth/me", { token: `${driverSignup.data.token}tampered` });
  assert.equal(meBad.status, 401);

  const meNoSecret = await reqJson({ ...env, JWT_SECRET: "" }, "GET", "/api/auth/me", {
    token: driverSignup.data.token
  });
  assert.equal(meNoSecret.status, 503);

  // Login works with valid password and rejects invalid password
  const loginBad = await reqJson(env, "POST", "/api/auth/login", {
    body: { email: "driver@example.com", password: "wrong-password" }
  });
  assert.equal(loginBad.status, 401);

  const loginOk = await reqJson(env, "POST", "/api/auth/login", {
    body: { email: "driver@example.com", password: "Password123!" }
  });
  assert.equal(loginOk.status, 200);
  assert.ok(loginOk.data.token);
});

test("Worker Google OAuth (/api/auth/google) Access Token & ID Token Verification, COPPA Age Gate & Role Safety", async () => {
  const FALLBACK_GOOGLE_CLIENT_ID =
    "998001117089-gcgri03h2ivlkh6lstvpbt08v6qcr21k.apps.googleusercontent.com";
  const env = {
    ...createTestEnv(),
    GOOGLE_CLIENT_ID: "test-google-client-id.apps.googleusercontent.com"
  };

  // Auth CORS preflight & response headers on /api/auth/*
  for (const authRoute of ["/api/auth/google", "/api/auth/login", "/api/auth/signup", "/api/auth/me"]) {
    const preflight = await reqJson(env, "OPTIONS", authRoute, { origin: "https://coderboss1287.github.io" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "https://coderboss1287.github.io");
    assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, POST, PUT, DELETE, OPTIONS");
    assert.equal(preflight.headers.get("access-control-allow-headers"), "Content-Type, Authorization");

    const noOriginPreflight = await reqJson(env, "OPTIONS", authRoute);
    assert.equal(noOriginPreflight.headers.get("access-control-allow-origin"), "*");
  }

  const unauthorizedMe = await reqJson(env, "GET", "/api/auth/me", { origin: "http://127.0.0.1:5173" });
  assert.equal(unauthorizedMe.status, 401);
  assert.equal(unauthorizedMe.headers.get("access-control-allow-origin"), "http://127.0.0.1:5173");

  // Fails closed when neither access_token nor credential is supplied
  const missingTokens = await reqJson(env, "POST", "/api/auth/google", {
    body: { role: "driver" },
    origin: "https://coderboss1287.github.io"
  });
  assert.equal(missingTokens.status, 400);
  assert.equal(missingTokens.headers.get("access-control-allow-origin"), "https://coderboss1287.github.io");

  const origFetch = globalThis.fetch;
  try {
    // 1. Access token verified using fallback client ID when GOOGLE_CLIENT_ID env var is empty
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (target.startsWith("https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=")) {
        return new Response(
          JSON.stringify({ azp: FALLBACK_GOOGLE_CLIENT_ID, aud: FALLBACK_GOOGLE_CLIENT_ID }),
          { status: 200 }
        );
      }
      if (target === "https://www.googleapis.com/oauth2/v3/userinfo") {
        assert.equal(init?.headers?.Authorization, "Bearer fallback-oauth-access-token");
        return new Response(
          JSON.stringify({
            email: "redirect-driver@example.com",
            email_verified: true,
            name: "Redirect Driver"
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch URL: ${target}`);
    };

    const fallbackOk = await reqJson({ ...env, GOOGLE_CLIENT_ID: "" }, "POST", "/api/auth/google", {
      body: { access_token: "fallback-oauth-access-token", role: "invalid-role" }
    });
    assert.equal(fallbackOk.status, 200);
    assert.ok(fallbackOk.data.token);
    assert.equal(fallbackOk.data.user.email, "redirect-driver@example.com");
    assert.equal(fallbackOk.data.user.full_name, "Redirect Driver");
    assert.equal(fallbackOk.data.user.role, "driver");

    const storedDobRow = await env.DB.prepare("SELECT date_of_birth FROM users WHERE email = ?")
      .bind("redirect-driver@example.com")
      .first();
    assert.equal(storedDobRow.date_of_birth, "2000-01-01");

    // Repeated parallel calls with same email do not trigger UNIQUE constraint 500
    const [r1, r2] = await Promise.all([
      reqJson({ ...env, GOOGLE_CLIENT_ID: "" }, "POST", "/api/auth/google", {
        body: { access_token: "fallback-oauth-access-token" }
      }),
      reqJson({ ...env, GOOGLE_CLIENT_ID: "" }, "POST", "/api/auth/google", {
        body: { access_token: "fallback-oauth-access-token" }
      })
    ]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);

    // 2. Access token rejected when both aud and azp mismatch expectedClientId
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ aud: "other-client.apps.googleusercontent.com", azp: "other-client.apps.googleusercontent.com" }),
        { status: 200 }
      );
    const badAccessAud = await reqJson(env, "POST", "/api/auth/google", {
      body: { access_token: "wrong-client-token" }
    });
    assert.equal(badAccessAud.status, 401);

    // 3. Access token rejected when userinfo reports unverified email
    globalThis.fetch = async (url) => {
      const target = String(url);
      if (target.includes("/oauth2/v3/tokeninfo")) {
        return new Response(JSON.stringify({ aud: env.GOOGLE_CLIENT_ID }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ email: "unverified@example.com", email_verified: false, name: "Unverified" }),
        { status: 200 }
      );
    };
    const unverifiedAccess = await reqJson(env, "POST", "/api/auth/google", {
      body: { access_token: "unverified-access-token" }
    });
    assert.equal(unverifiedAccess.status, 401);

    // 4. Access token signup enforces COPPA 13+ check when date_of_birth is provided
    globalThis.fetch = async (url) => {
      const target = String(url);
      if (target.includes("/oauth2/v3/tokeninfo")) {
        return new Response(JSON.stringify({ azp: env.GOOGLE_CLIENT_ID }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ email: "minor-access@example.com", email_verified: true, name: "Minor Access" }),
        { status: 200 }
      );
    };
    const minorAccessRes = await reqJson(env, "POST", "/api/auth/google", {
      body: { access_token: "minor-token", role: "owner", date_of_birth: "2018-01-01" }
    });
    assert.equal(minorAccessRes.status, 400);
    assert.equal(minorAccessRes.data.error, "You must be at least 13 years old.");

    // 5. ID token credential flow: non-200 tokeninfo response rejected with 401
    globalThis.fetch = async () => new Response(JSON.stringify({ error_description: "Invalid Value" }), { status: 400 });
    const badToken = await reqJson(env, "POST", "/api/auth/google", { body: { credential: "bad-token" } });
    assert.equal(badToken.status, 401);

    // 6. ID token audience mismatch rejected with 401
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ aud: "other-client.apps.googleusercontent.com", email: "alice@example.com", email_verified: "true", name: "Alice" }),
        { status: 200 }
      );
    assert.equal(
      (await reqJson(env, "POST", "/api/auth/google", { body: { credential: "wrong-aud" } })).status,
      401
    );

    // 7. ID token unverified email rejected with 401
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ aud: env.GOOGLE_CLIENT_ID, email: "alice@example.com", email_verified: "false", name: "Alice" }),
        { status: 200 }
      );
    assert.equal(
      (await reqJson(env, "POST", "/api/auth/google", { body: { credential: "unverified-email" } })).status,
      401
    );

    // 8. Valid Google ID token + underage date_of_birth rejected under COPPA (403)
    globalThis.fetch = async (url) => {
      assert.ok(String(url).startsWith("https://oauth2.googleapis.com/tokeninfo?id_token="));
      return new Response(
        JSON.stringify({
          aud: env.GOOGLE_CLIENT_ID,
          email: "young@example.com",
          email_verified: "true",
          name: "Young Kid"
        }),
        { status: 200 }
      );
    };
    const underageGoogle = await reqJson(env, "POST", "/api/auth/google", {
      body: { credential: "valid-token", role: "owner", date_of_birth: "2018-01-01" }
    });
    assert.equal(underageGoogle.status, 400);
    assert.equal(underageGoogle.data.error, "You must be at least 13 years old.");
    const notInserted = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind("young@example.com").first();
    assert.equal(notInserted, null);

    // 9. Valid Google signup creates user with password_hash='GOOGLE_OAUTH', clamped role, and working JWT
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          aud: env.GOOGLE_CLIENT_ID,
          email: "google-host@example.com",
          email_verified: "true",
          name: "Google Host"
        }),
        { status: 200 }
      );
    const createdGoogle = await reqJson(env, "POST", "/api/auth/google", {
      body: { credential: "valid-token-host", role: "owner", date_of_birth: "1994-05-20" }
    });
    assert.equal(createdGoogle.status, 200);
    assert.ok(createdGoogle.data.token);
    assert.equal(createdGoogle.data.user.email, "google-host@example.com");
    assert.equal(createdGoogle.data.user.full_name, "Google Host");
    assert.equal(createdGoogle.data.user.role, "owner");

    const rowInDb = await env.DB.prepare("SELECT password_hash, role FROM users WHERE email = ?")
      .bind("google-host@example.com")
      .first();
    assert.equal(rowInDb.password_hash, "GOOGLE_OAUTH");
    assert.equal(rowInDb.role, "owner");

    // Password login cannot authenticate as GOOGLE_OAUTH account
    const pwdAttempt = await reqJson(env, "POST", "/api/auth/login", {
      body: { email: "google-host@example.com", password: "GOOGLE_OAUTH" }
    });
    assert.equal(pwdAttempt.status, 401);

    // Returned JWT authenticates /api/auth/me cleanly
    const meRes = await reqJson(env, "GET", "/api/auth/me", { token: createdGoogle.data.token });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.email, "google-host@example.com");

    // Returning Google sign-in does not overwrite existing role even if different role sent
    const repeatGoogle = await reqJson(env, "POST", "/api/auth/google", {
      body: { credential: "valid-token-host", role: "driver" }
    });
    assert.equal(repeatGoogle.status, 200);
    assert.equal(repeatGoogle.data.user.role, "owner");

    // 10. Strict NOT NULL date_of_birth column without DEFAULT succeeds cleanly when omitted
    const strictEnv = createTestEnv();
    strictEnv.GOOGLE_CLIENT_ID = env.GOOGLE_CLIENT_ID;
    strictEnv.DB.sqlite.exec(`
      DROP TABLE users;
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name TEXT,
        phone TEXT,
        role TEXT DEFAULT 'driver',
        date_of_birth TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
    `);
    const strictInsertRes = await reqJson(strictEnv, "POST", "/api/auth/google", {
      body: { credential: "strict-not-null-dob" }
    });
    assert.equal(strictInsertRes.status, 200);
    const strictRow = await strictEnv.DB.prepare("SELECT date_of_birth, role FROM users WHERE email = ?")
      .bind("google-host@example.com")
      .first();
    assert.equal(strictRow.date_of_birth, "2000-01-01");
    assert.equal(strictRow.role, "driver");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Worker Listings, Atomic Batch Bookings, Cross-User IDOR & PIN Verification", async () => {
  const env = createTestEnv();

  const hostRes = await reqJson(env, "POST", "/api/auth/signup", {
    body: { email: "host-a@example.com", password: "Password123!", full_name: "Host Alice", role: "owner" }
  });
  const driverRes = await reqJson(env, "POST", "/api/auth/signup", {
    body: { email: "driver-b@example.com", password: "Password123!", full_name: "Driver Bob" }
  });
  const outsiderRes = await reqJson(env, "POST", "/api/auth/signup", {
    body: { email: "outsider-c@example.com", password: "Password123!", full_name: "Outsider Eve" }
  });

  const host = hostRes.data;
  const driver = driverRes.data;
  const outsider = outsiderRes.data;

  // Spoofed host_id in POST /api/listings is ignored; JWT user.id is forced
  const listingRes = await reqJson(env, "POST", "/api/listings", {
    token: host.token,
    body: {
      host_id: outsider.user.id,
      title: "BKC Executive Slot",
      address: "BKC G Block, Mumbai",
      lat: 19.0657,
      lng: 72.8687,
      hourly_rate: 100,
      amenities: ["CCTV", "Covered"]
    }
  });
  assert.equal(listingRes.status, 201);
  const listing = listingRes.data.listing;
  assert.equal(listing.host_id, host.user.id);

  // Cross-user DELETE /api/listings/:id returns 403
  const forbiddenDel = await reqJson(env, "DELETE", `/api/listings/${listing.id}`, { token: outsider.token });
  assert.equal(forbiddenDel.status, 403);

  // Driver books 2 hours while attempting to forge total_price=1 and host_id=outsider
  const bookRes = await reqJson(env, "POST", "/api/bookings", {
    token: driver.token,
    body: {
      listing_id: listing.id,
      host_id: outsider.user.id,
      total_price: 1,
      start_time: "2026-12-10T10:00:00Z",
      end_time: "2026-12-10T12:00:00Z"
    }
  });
  assert.equal(bookRes.status, 201);
  const booking = bookRes.data.booking;
  assert.equal(booking.host_id, host.user.id);
  assert.equal(booking.user_id, driver.user.id);
  assert.equal(booking.total_price, 200);
  assert.match(booking.gate_pin, /^\d{4}$/);

  // Overlapping booking via env.DB.batch() is atomically blocked with 409 Conflict
  const overlapRes = await reqJson(env, "POST", "/api/bookings", {
    token: outsider.token,
    body: {
      listing_id: listing.id,
      start_time: "2026-12-10T11:00:00Z",
      end_time: "2026-12-10T13:00:00Z"
    }
  });
  assert.equal(overlapRes.status, 409);

  // Non-overlapping window succeeds
  const adjacentRes = await reqJson(env, "POST", "/api/bookings", {
    token: outsider.token,
    body: {
      listing_id: listing.id,
      start_time: "2026-12-10T12:00:00Z",
      end_time: "2026-12-10T13:00:00Z"
    }
  });
  assert.equal(adjacentRes.status, 201);

  // Host sees booking in GET /api/bookings WITHOUT raw gate_pin; Driver sees raw gate_pin
  const hostBookings = await reqJson(env, "GET", "/api/bookings", { token: host.token });
  assert.equal(hostBookings.status, 200);
  const hostSeenBooking = hostBookings.data.bookings.find((b) => b.id === booking.id);
  assert.ok(hostSeenBooking);
  assert.equal(hostSeenBooking.gate_pin, null);

  const driverBookings = await reqJson(env, "GET", "/api/bookings", { token: driver.token });
  assert.equal(driverBookings.data.bookings.length, 1);
  assert.equal(driverBookings.data.bookings[0].gate_pin, booking.gate_pin);

  // Cross-user verify-pin blocked with 403 (driver & outsider)
  assert.equal(
    (await reqJson(env, "POST", `/api/bookings/${booking.id}/verify-pin`, {
      token: driver.token,
      body: { pin: booking.gate_pin }
    })).status,
    403
  );
  assert.equal(
    (await reqJson(env, "POST", `/api/bookings/${booking.id}/verify-pin`, {
      token: outsider.token,
      body: { pin: booking.gate_pin }
    })).status,
    403
  );

  // Wrong PIN by host rejected with 401
  assert.equal(
    (await reqJson(env, "POST", `/api/bookings/${booking.id}/verify-pin`, {
      token: host.token,
      body: { pin: "0000" === booking.gate_pin ? "0001" : "0000" }
    })).status,
    401
  );

  // Valid PIN check-in by host sets checked_in_at & payment_status='paid'
  const verifyOk = await reqJson(env, "POST", `/api/bookings/${booking.id}/verify-pin`, {
    token: host.token,
    body: { pin: booking.gate_pin }
  });
  assert.equal(verifyOk.status, 200);
  assert.equal(verifyOk.data.verified, true);
  assert.equal(verifyOk.data.booking.status, "checked_in");
  assert.equal(verifyOk.data.booking.payment_status, "paid");
  assert.ok(verifyOk.data.booking.checked_in_at);
  assert.equal(verifyOk.data.booking.gate_pin, undefined);

  // Already checked-in booking cannot be cancelled (400)
  const cancelCheckedIn = await reqJson(env, "POST", `/api/bookings/${booking.id}/cancel`, { token: driver.token });
  assert.equal(cancelCheckedIn.status, 400);

  // Host can quick-verify active adjacent booking via verify-pin-by-code
  const adjacentBooking = adjacentRes.data.booking;
  const quickRes = await reqJson(env, "POST", "/api/bookings/verify-pin-by-code", {
    token: host.token,
    body: { pin: adjacentBooking.gate_pin }
  });
  assert.equal(quickRes.status, 200);
  assert.equal(quickRes.data.verified, true);
  assert.equal(quickRes.data.booking.id, adjacentBooking.id);

  // PATCH listing blocks non-owner (403) and lets owner update hourly_rate
  assert.equal(
    (await reqJson(env, "PATCH", `/api/listings/${listing.id}`, {
      token: outsider.token,
      body: { hourly_rate: 999 }
    })).status,
    403
  );
  const patchOk = await reqJson(env, "PATCH", `/api/listings/${listing.id}`, {
    token: host.token,
    body: { hourly_rate: 150 }
  });
  assert.equal(patchOk.status, 200);
  assert.equal(patchOk.data.listing.hourly_rate, 150);

  // Owner can delete own listing
  const ownerDel = await reqJson(env, "DELETE", `/api/listings/${listing.id}`, { token: host.token });
  assert.equal(ownerDel.status, 200);
  assert.equal((await reqJson(env, "GET", "/api/listings")).data.listings.length, 0);
});

test("Worker R2 Image Upload Rejects XSS/SVG and Serves Valid PNG with Safe Headers", async () => {
  const env = createTestEnv();
  const userRes = await reqJson(env, "POST", "/api/auth/signup", {
    body: { email: "uploader@example.com", password: "Password123!", full_name: "Uploader" }
  });
  const token = userRes.data.token;

  // Unauthenticated upload rejected
  const unauthForm = new FormData();
  unauthForm.append("file", new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], { type: "image/png" }), "test.png");
  const unauthRes = await app.fetch(new Request("https://api.parkit.test/api/upload", { method: "POST", body: unauthForm }), env);
  assert.equal(unauthRes.status, 401);

  // SVG / HTML payload disguised as PNG rejected via magic bytes check (415)
  const evilForm = new FormData();
  evilForm.append("file", new Blob(["<svg onload='alert(1)'></svg>"], { type: "image/png" }), "xss.png");
  const evilRes = await app.fetch(
    new Request("https://api.parkit.test/api/upload", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: evilForm
    }),
    env
  );
  assert.equal(evilRes.status, 415);

  // Valid PNG magic bytes accepted and served back securely
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const validForm = new FormData();
  validForm.append("file", new Blob([pngBytes], { type: "image/png" }), "spot.png");
  const uploadRes = await app.fetch(
    new Request("https://api.parkit.test/api/upload", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: validForm
    }),
    env
  );
  assert.equal(uploadRes.status, 201);
  const uploadJson = await uploadRes.json();
  assert.match(uploadJson.url, /^\/api\/images\/img-[0-9a-f-]{36}\.png$/);

  const imgRes = await app.fetch(new Request(`https://api.parkit.test${uploadJson.url}`), env);
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers.get("content-type"), "image/png");
  assert.equal(imgRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(imgRes.headers.get("content-security-policy"), "default-src 'none'");
});
