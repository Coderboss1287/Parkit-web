/**
 * PARKIT — Centralized Input Sanitization, Validation & Client Rate-Limiting Utilities
 */

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "/": "&#x2F;"
};

/**
 * Escapes untrusted text before inserting into Leaflet tooltips/divIcon HTML templates.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"'/]/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

/**
 * Strips ASCII control characters and enforces length constraints.
 */
export function sanitizeText(value, { maxLength = 200, allowNewlines = false } = {}) {
  if (typeof value !== "string") return "";
  const controlRegex = allowNewlines
    ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
    : /[\u0000-\u001F\u007F]/g;

  const cleaned = value.replace(controlRegex, " ").replace(/[<>]/g, "").trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

/**
 * Validates WGS84 latitude/longitude bounds strictly as finite numbers.
 */
export function isValidCoordinate(lat, lng) {
  const numLat = typeof lat === "number" ? lat : parseFloat(lat);
  const numLng = typeof lng === "number" ? lng : parseFloat(lng);
  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180
  );
}

/**
 * Enforces numeric range bounds safely.
 */
export function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

/**
 * Validates external image URLs to permit only HTTPS (or safe app-relative asset paths).
 */
export function sanitizeImageUrl(
  url,
  fallbackUrl = "https://images.unsplash.com/photo-1590674899484-d5640e854abe?auto=format&fit=crop&w=1000&q=80"
) {
  if (typeof url !== "string") return fallbackUrl;
  const trimmed = url.trim();
  if (!trimmed) return fallbackUrl;
  if ((trimmed.startsWith("/") && !trimmed.startsWith("//")) || trimmed.startsWith("./")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {}
  return fallbackUrl;
}

/**
 * Normalizes and validates an Indian vehicle license plate string (e.g. MH 01 AB 1234).
 */
export function sanitizeVehiclePlate(value) {
  if (typeof value !== "string") return "";
  const cleaned = value.toUpperCase().replace(/[^A-Z0-9\s-]/g, "").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 15);
}

export function isValidVehiclePlate(value) {
  const cleaned = sanitizeVehiclePlate(value);
  return cleaned.length >= 4 && cleaned.length <= 15 && /[A-Z]/.test(cleaned) && /\d/.test(cleaned);
}

/**
 * Sanitizes and validates phone numbers (optional field; 7 to 15 digits when supplied).
 */
export function sanitizePhone(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[^0-9+\-\s()]/g, "").trim().slice(0, 20);
}

export function isValidOptionalPhone(value) {
  const cleaned = sanitizePhone(value);
  if (!cleaned) return true;
  const digits = cleaned.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Checks whether a candidate backend origin is HTTPS (or local loopback during local development).
 */
export function isAllowedBackendOrigin(url) {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "https:") {
      return !parsed.hostname.endsWith("github.io");
    }
    const isLoopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    const appIsLocal =
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
    return parsed.protocol === "http:" && isLoopback && appIsLocal;
  } catch {
    return false;
  }
}

/**
 * Lightweight client-side sliding cooldown rate-limiter to mitigate accidental double-submits
 * and abusive rapid endpoint requests.
 */
const actionTimestamps = new Map();

export function enforceActionCooldown(actionKey, cooldownMs = 1500) {
  const now = Date.now();
  const last = actionTimestamps.get(actionKey) || 0;
  const remaining = cooldownMs - (now - last);
  if (remaining > 0) {
    const waitSeconds = Math.ceil(remaining / 1000);
    throw new Error(`Too many requests. Please wait ${waitSeconds}s before trying again.`);
  }
  actionTimestamps.set(actionKey, now);
}

export function maskPhoneNumber(value) {
  const cleaned = sanitizePhone(String(value || ""));
  if (!cleaned) return "+91 98200 •••••";
  if (cleaned.includes("•")) return cleaned;
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length <= 4) return "••••••••";
  if (cleaned.startsWith("+")) {
    const visible = cleaned.slice(0, Math.min(8, cleaned.length - 4)).trimEnd();
    return `${visible} •••••`;
  }
  return `${cleaned.slice(0, Math.max(2, Math.min(5, cleaned.length - 4)))}•••••`;
}

/**
 * Constant-time string comparison for digest verification to limit timing side channels.
 */
export function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Centralized ownership authorization check for parking listings.
 */
export function isAuthorizedListingOwnerForUser(targetListing, actorUser, { allowAdmin = false } = {}) {
  if (!targetListing || !actorUser?.id) return false;
  if (allowAdmin && actorUser.role === "admin") return true;
  return (
    targetListing.ownerId === actorUser.id ||
    targetListing.hostId === actorUser.id ||
    targetListing.userId === actorUser.id ||
    targetListing.host_id === actorUser.id ||
    targetListing.user_id === actorUser.id ||
    targetListing.owner?.id === actorUser.id
  );
}

/**
 * Centralized authorization check for cancelling a booking (booker or authorized host/admin, non-checked-in only).
 */
export function canUserCancelBooking(booking, parentListing, actorUser, { allowAdmin = false } = {}) {
  if (!booking || !actorUser?.id) return false;
  if (String(booking.status || "").toLowerCase() === "checked_in") return false;
  if (allowAdmin && actorUser.role === "admin") return true;
  if (booking.userId && booking.userId === actorUser.id) return true;
  if (booking.user_id && booking.user_id === actorUser.id) return true;
  if (!booking.userId && !booking.user_id && actorUser.email && booking.userEmail) {
    if (booking.userEmail.toLowerCase() === actorUser.email.toLowerCase()) return true;
  }
  return Boolean(parentListing && isAuthorizedListingOwnerForUser(parentListing, actorUser, { allowAdmin }));
}

/**
 * Centralized authorization check for host Gate PIN check-in (strictly listing host or admin).
 */
export function canUserCheckInBooking(booking, parentListing, actorUser, { allowAdmin = false } = {}) {
  if (!booking || !actorUser?.id) return false;
  if (allowAdmin && actorUser.role === "admin") return true;
  if (parentListing) {
    return isAuthorizedListingOwnerForUser(parentListing, actorUser, { allowAdmin });
  }
  return booking.hostId === actorUser.id || booking.ownerId === actorUser.id;
}

/**
 * Neutral COPPA age-gate validator. Rejects invalid, future, or underage (< minimumAge) dates.
 */
export function validateMinimumAge(birthDateStr, minimumAge = 13, referenceDate = new Date()) {
  if (typeof birthDateStr !== "string") {
    return { valid: false, code: "INVALID_DOB", message: "Please enter a valid date of birth." };
  }
  const trimmed = birthDateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { valid: false, code: "INVALID_DOB", message: "Please enter a valid date of birth." };
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day ||
    year < 1900
  ) {
    return { valid: false, code: "INVALID_DOB", message: "Please enter a valid date of birth." };
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();
  if (
    year > refYear ||
    (year === refYear && month > refMonth) ||
    (year === refYear && month === refMonth && day > refDay)
  ) {
    return { valid: false, code: "INVALID_DOB", message: "Please enter a valid date of birth." };
  }

  let age = refYear - year;
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1;
  }

  if (age < minimumAge) {
    return {
      valid: false,
      code: "UNDER_MINIMUM_AGE",
      message: "Sorry, you are not eligible to create a PARKIT account."
    };
  }

  return { valid: true, age, normalizedBirthDate: trimmed };
}

/**
 * Generates a cryptographically strong, unbiased 4-digit Gate PIN [1000..9999].
 */
export function generateSecureGatePin() {
  const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj?.getRandomValues) {
    const buf = new Uint16Array(1);
    let val;
    do {
      cryptoObj.getRandomValues(buf);
      val = buf[0];
    } while (val >= 63000); // Rejection sampling eliminates modulo bias (9000 * 7 = 63000)
    return String(1000 + (val % 9000));
  }
  throw new Error("Cryptographically secure random generator is unavailable.");
}
