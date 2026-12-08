const PBKDF2_ITERATIONS = 100_000;
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function base64UrlEncode(input) {
  const bytes = typeof input === "string" ? encoder.encode(input) : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecodeToBytes(str) {
  if (typeof str !== "string" || !/^[A-Za-z0-9_-]+$/.test(str)) {
    return null;
  }
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(password, existingSaltBytes = null) {
  const salt = existingSaltBytes || crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  return `${bytesToHex(salt)}:${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") {
    return false;
  }
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const saltBytes = hexToBytes(parts[0]);
  if (!saltBytes || saltBytes.length < 16) return false;
  const derived = await hashPassword(password, saltBytes);
  return constantTimeEqual(derived, storedHash);
}

async function importHmacKey(secret, usage) {
  if (typeof secret !== "string" || secret.trim().length < 16) {
    throw new Error("JWT_SECRET is not configured with sufficient entropy.");
  }
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret.trim()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage]
  );
}

export async function signJwt(payload, secret, ttlSeconds = 86_400) {
  const now = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + ttlSeconds
    })
  );
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await importHmacKey(secret, "sign");
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput));
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export async function verifyJwt(token, secret) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const headerBytes = base64UrlDecodeToBytes(headerB64);
  const payloadBytes = base64UrlDecodeToBytes(payloadB64);
  const sigBytes = base64UrlDecodeToBytes(sigB64);
  if (!headerBytes || !payloadBytes || !sigBytes) return null;

  try {
    const header = JSON.parse(decoder.decode(headerBytes));
    if (header?.alg !== "HS256" || header?.typ !== "JWT") return null;

    const key = await importHmacKey(secret, "verify");
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      encoder.encode(`${headerB64}.${payloadB64}`)
    );
    if (!valid) return null;

    const claims = JSON.parse(decoder.decode(payloadBytes));
    const now = Math.floor(Date.now() / 1000);
    if (!claims?.sub || typeof claims.exp !== "number" || claims.exp <= now) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function generateGatePin() {
  const buf = new Uint16Array(1);
  let val;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= 63000);
  return String(1000 + (val % 9000));
}

export function sanitizeText(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F<>]/g, " ").trim().slice(0, maxLength);
}

export function sanitizeEmail(value) {
  const clean = sanitizeText(value, 254).toLowerCase();
  return EMAIL_REGEX.test(clean) ? clean : "";
}

export function sanitizeImageUrl(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/images/") && !trimmed.includes("..")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {}
  return null;
}

export function validateMinimumAge(birthDateStr, minimumAge = 13) {
  if (typeof birthDateStr !== "string") return { valid: false, message: "Invalid date of birth." };
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDateStr.trim());
  if (!match) return { valid: false, message: "Invalid date of birth." };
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
    return { valid: false, message: "Invalid date of birth." };
  }
  const now = new Date();
  const refY = now.getUTCFullYear();
  const refM = now.getUTCMonth() + 1;
  const refD = now.getUTCDate();
  if (year > refY || (year === refY && month > refM) || (year === refY && month === refM && day > refD)) {
    return { valid: false, message: "Invalid date of birth." };
  }
  let age = refY - year;
  if (refM < month || (refM === month && refD < day)) age -= 1;
  if (age < minimumAge) {
    return { valid: false, message: "Sorry, you are not eligible to create a PARKIT account." };
  }
  return { valid: true, age };
}

export function detectSafeImageType(uint8) {
  if (!(uint8 instanceof Uint8Array) || uint8.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    uint8[0] === 0x89 &&
    uint8[1] === 0x50 &&
    uint8[2] === 0x4e &&
    uint8[3] === 0x47 &&
    uint8[4] === 0x0d &&
    uint8[5] === 0x0a &&
    uint8[6] === 0x1a &&
    uint8[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // JPEG: FF D8 FF
  if (uint8[0] === 0xff && uint8[1] === 0xd8 && uint8[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // WEBP: RIFF....WEBP
  if (
    uint8[0] === 0x52 &&
    uint8[1] === 0x49 &&
    uint8[2] === 0x46 &&
    uint8[3] === 0x46 &&
    uint8[8] === 0x57 &&
    uint8[9] === 0x45 &&
    uint8[10] === 0x42 &&
    uint8[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}
