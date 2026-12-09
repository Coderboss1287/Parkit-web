import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  constantTimeEqual,
  detectSafeImageType,
  generateGatePin,
  hashPassword,
  sanitizeEmail,
  sanitizeImageUrl,
  sanitizeText,
  signJwt,
  validateMinimumAge,
  verifyJwt,
  verifyPassword
} from "./crypto.js";

const ALLOWED_ORIGINS = [
  "https://coderboss1287.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173"
];

const AUTH_ROUTES_CORS_METHODS = "GET, POST, PUT, DELETE, OPTIONS";
const AUTH_ROUTES_CORS_HEADERS = "Content-Type, Authorization";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const IMAGE_KEY_REGEX = /^img-[0-9a-f-]{36}\.(png|jpg|webp)$/;

const app = new Hono();

// Security headers across all Worker responses
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});

// Permissive CORS for auth endpoints (/api/auth/*) so preflight & JSON errors never fail on Origin/4xx/5xx
app.use("/api/auth/*", async (c, next) => {
  const reqOrigin = c.req.header("Origin");
  const allowOrigin = reqOrigin || "*";

  if (c.req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": allowOrigin,
        "Access-Control-Allow-Methods": AUTH_ROUTES_CORS_METHODS,
        "Access-Control-Allow-Headers": AUTH_ROUTES_CORS_HEADERS,
        "Access-Control-Max-Age": "86400"
      }
    });
  }

  await next();
  c.header("Access-Control-Allow-Origin", allowOrigin);
  c.header("Access-Control-Allow-Methods", AUTH_ROUTES_CORS_METHODS);
  c.header("Access-Control-Allow-Headers", AUTH_ROUTES_CORS_HEADERS);
});

// Strict origin allowlist CORS for general API routes
app.use(
  "/api/*",
  async (c, next) => {
    if (c.req.path.startsWith("/api/auth/")) {
      return next();
    }
    return cors({
      origin: (origin) => (ALLOWED_ORIGINS.includes(origin) ? origin : ""),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      maxAge: 86400
    })(c, next);
  }
);

app.onError((err, c) => {
  const isAuthPath = c.req.path.startsWith("/api/auth/");
  const reqOrigin = c.req.header("Origin");
  const headers = {
    "Content-Type": "application/json"
  };
  if (isAuthPath) {
    headers["Access-Control-Allow-Origin"] = reqOrigin || "*";
    headers["Access-Control-Allow-Methods"] = AUTH_ROUTES_CORS_METHODS;
    headers["Access-Control-Allow-Headers"] = AUTH_ROUTES_CORS_HEADERS;
  } else if (reqOrigin && ALLOWED_ORIGINS.includes(reqOrigin)) {
    headers["Access-Control-Allow-Origin"] = reqOrigin;
  }
  return new Response(
    JSON.stringify({ error: "Internal server error." }),
    { status: 500, headers }
  );
});

function serializePublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name || null,
    phone: row.phone || null,
    role: row.role || "driver",
    created_at: row.created_at || null
  };
}

async function usersTableHasDobColumn(db) {
  try {
    const info = await db.prepare("PRAGMA table_info(users)").all();
    const cols = Array.isArray(info?.results) ? info.results : [];
    return cols.some((col) => String(col?.name || "").toLowerCase() === "date_of_birth");
  } catch {
    return false;
  }
}

async function insertUserSafely(
  db,
  { id, email, passwordHash, fullName, phone, role, dateOfBirth = "2000-01-01" }
) {
  const safeRole = role === "owner" ? "owner" : "driver";
  const safeDob = dateOfBirth && String(dateOfBirth).trim() ? String(dateOfBirth).trim() : "2000-01-01";
  const hasDob = await usersTableHasDobColumn(db);

  if (hasDob) {
    await db
      .prepare(
        "INSERT OR IGNORE INTO users (id, email, password_hash, full_name, phone, role, date_of_birth) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(id, email, passwordHash, fullName || "PARKIT User", phone ?? null, safeRole, safeDob)
      .run();
  } else {
    await db
      .prepare(
        "INSERT OR IGNORE INTO users (id, email, password_hash, full_name, phone, role) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .bind(id, email, passwordHash, fullName || "PARKIT User", phone ?? null, safeRole)
      .run();
  }

  return db
    .prepare("SELECT id, email, full_name, phone, role, created_at FROM users WHERE email = ?")
    .bind(email)
    .first();
}

function parseListingRow(row) {
  if (!row) return null;
  const parseJsonField = (val, fallback) => {
    if (Array.isArray(val) || (val && typeof val === "object")) return val;
    if (typeof val !== "string" || !val.trim()) return fallback;
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  };
  return {
    ...row,
    amenities: parseJsonField(row.amenities, []),
    hours: parseJsonField(row.hours, null),
    is_active: Number(row.is_active ?? 1) === 1
  };
}

function parseBookingForActor(row, actorUserId) {
  if (!row) return null;
  const isBooker = row.user_id === actorUserId;
  return {
    id: row.id,
    listing_id: row.listing_id,
    user_id: row.user_id,
    host_id: row.host_id,
    start_time: row.start_time,
    end_time: row.end_time,
    total_price: row.total_price,
    // Hosts verify PINs server-side via /verify-pin and never read raw driver gate PINs
    gate_pin: isBooker ? row.gate_pin : null,
    status: row.status,
    payment_status: row.payment_status,
    checked_in_at: row.checked_in_at || null,
    created_at: row.created_at || null
  };
}

function parseBookingWindow(startTime, endTime) {
  if (typeof startTime !== "string" || typeof endTime !== "string") return null;
  const start = startTime.trim();
  const end = endTime.trim();
  if (!start || !end || start.length > 64 || end.length > 64) return null;

  const hhmm = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const m1 = hhmm.exec(start);
  const m2 = hhmm.exec(end);
  if (m1 && m2) {
    const mins1 = Number.parseInt(m1[1], 10) * 60 + Number.parseInt(m1[2], 10);
    const mins2 = Number.parseInt(m2[1], 10) * 60 + Number.parseInt(m2[2], 10);
    if (mins2 <= mins1) return null;
    return { startNorm: start, endNorm: end, durationHours: (mins2 - mins1) / 60 };
  }

  const t1 = Date.parse(start);
  const t2 = Date.parse(end);
  if (Number.isFinite(t1) && Number.isFinite(t2) && t2 > t1) {
    return {
      startNorm: new Date(t1).toISOString(),
      endNorm: new Date(t2).toISOString(),
      durationHours: (t2 - t1) / 3_600_000
    };
  }
  return null;
}

async function requireAuth(c, next) {
  if (!c.env?.JWT_SECRET || String(c.env.JWT_SECRET).trim().length < 16) {
    return c.json({ error: "Server authentication is not configured." }, 503);
  }
  const authHeader = c.req.header("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized: Bearer token required." }, 401);
  }
  const token = authHeader.slice(7).trim();
  const claims = await verifyJwt(token, c.env.JWT_SECRET);
  if (!claims?.sub) {
    return c.json({ error: "Unauthorized: Invalid or expired token." }, 401);
  }

  const user = await c.env.DB.prepare(
    "SELECT id, email, full_name, phone, role, created_at FROM users WHERE id = ?"
  )
    .bind(claims.sub)
    .first();

  if (!user) {
    return c.json({ error: "Unauthorized: User account no longer exists." }, 401);
  }

  c.set("user", user);
  await next();
}

app.get("/api/health", (c) => {
  return c.json({ status: "ok", service: "parkit-api" });
});

// =============================================================================
// AUTH ROUTES
// =============================================================================

app.post("/api/auth/signup", async (c) => {
  if (!c.env?.JWT_SECRET || String(c.env.JWT_SECRET).trim().length < 16) {
    return c.json({ error: "Server authentication is not configured." }, 503);
  }

  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const email = sanitizeEmail(body?.email);
  const password = typeof body?.password === "string" ? body.password : "";
  const fullName = sanitizeText(body?.full_name ?? body?.fullName ?? "", 100);
  const phone = body?.phone ? sanitizeText(String(body.phone), 24) : null;
  const role = body?.role === "owner" ? "owner" : "driver";
  const birthDate = body?.birth_date ?? body?.birthDate;

  if (!email) {
    return c.json({ error: "A valid email address is required." }, 400);
  }
  if (password.length < 6 || password.length > 128) {
    return c.json({ error: "Password must be between 6 and 128 characters." }, 400);
  }
  let normalizedBirthDate = "2000-01-01";
  if (birthDate !== undefined && birthDate !== null && String(birthDate).trim() !== "") {
    const ageCheck = validateMinimumAge(String(birthDate), 13);
    if (!ageCheck.valid) {
      return c.json({ error: ageCheck.message }, 403);
    }
    normalizedBirthDate = ageCheck.normalizedBirthDate;
  }

  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(email)
    .first();
  if (existing) {
    return c.json({ error: "An account with this email already exists." }, 409);
  }

  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);

  const createdUser = await insertUserSafely(c.env.DB, {
    id: userId,
    email,
    passwordHash,
    fullName: fullName || "PARKIT User",
    phone,
    role,
    dateOfBirth: normalizedBirthDate
  });

  const token = await signJwt(
    { sub: createdUser.id, email: createdUser.email, role: createdUser.role },
    c.env.JWT_SECRET
  );

  return c.json({ token, user: serializePublicUser(createdUser) }, 201);
});

app.post("/api/auth/login", async (c) => {
  if (!c.env?.JWT_SECRET || String(c.env.JWT_SECRET).trim().length < 16) {
    return c.json({ error: "Server authentication is not configured." }, 503);
  }

  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const email = sanitizeEmail(body?.email);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || password.length > 128) {
    return c.json({ error: "Invalid email or password." }, 401);
  }

  const row = await c.env.DB.prepare(
    "SELECT id, email, password_hash, full_name, phone, role, created_at FROM users WHERE email = ?"
  )
    .bind(email)
    .first();

  if (!row) {
    // Perform dummy derivation to normalize timing when account does not exist
    await hashPassword(password);
    return c.json({ error: "Invalid email or password." }, 401);
  }

  const isMatch = await verifyPassword(password, row.password_hash);
  if (!isMatch) {
    return c.json({ error: "Invalid email or password." }, 401);
  }

  const token = await signJwt(
    { sub: row.id, email: row.email, role: row.role },
    c.env.JWT_SECRET
  );

  return c.json({ token, user: serializePublicUser(row) }, 200);
});

const DEFAULT_GOOGLE_CLIENT_ID =
  "998001117089-gcgri03h2ivlkh6lstvpbt08v6qcr21k.apps.googleusercontent.com";

app.post("/api/auth/google", async (c) => {
  if (!c.env?.JWT_SECRET || String(c.env.JWT_SECRET).trim().length < 16) {
    return c.json({ error: "Server authentication is not configured." }, 503);
  }
  const expectedClientId = String(
    c.env?.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID
  ).trim();

  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const accessToken = typeof body?.access_token === "string" ? body.access_token.trim() : "";
  const credential = typeof body?.credential === "string" ? body.credential.trim() : "";

  if ((!accessToken && !credential) || accessToken.length > 8192 || credential.length > 8192) {
    return c.json({ error: "A valid Google access_token or ID credential is required." }, 400);
  }

  let verifiedEmailRaw = "";
  let verifiedNameRaw = "";

  if (accessToken) {
    let tokenInfoRes;
    try {
      tokenInfoRes = await fetch(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
      );
    } catch {
      return c.json({ error: "Failed to verify Google access token upstream." }, 502);
    }

    if (!tokenInfoRes.ok) {
      return c.json({ error: "Unauthorized: Invalid Google access token." }, 401);
    }

    let tokenInfo;
    try {
      tokenInfo = await tokenInfoRes.json();
    } catch {
      return c.json({ error: "Unauthorized: Malformed Google tokeninfo response." }, 401);
    }

    if (
      !tokenInfo ||
      (tokenInfo.aud !== expectedClientId && tokenInfo.azp !== expectedClientId)
    ) {
      return c.json({ error: "Unauthorized: Google access token client mismatch." }, 401);
    }

    let profileRes;
    try {
      profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      });
    } catch {
      return c.json({ error: "Failed to fetch Google user profile upstream." }, 502);
    }

    if (!profileRes.ok) {
      return c.json({ error: "Unauthorized: Failed to load Google user profile." }, 401);
    }

    let profile;
    try {
      profile = await profileRes.json();
    } catch {
      return c.json({ error: "Unauthorized: Malformed Google user profile response." }, 401);
    }

    const emailVerified = profile?.email_verified ?? tokenInfo?.email_verified;
    if (emailVerified !== true && String(emailVerified).toLowerCase() !== "true") {
      return c.json({ error: "Unauthorized: Google email address is not verified." }, 401);
    }

    verifiedEmailRaw = profile?.email || tokenInfo?.email || "";
    verifiedNameRaw = profile?.name || "";
  } else {
    let tokenInfoRes;
    try {
      tokenInfoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
    } catch {
      return c.json({ error: "Failed to verify Google token upstream." }, 502);
    }

    if (!tokenInfoRes.ok) {
      return c.json({ error: "Unauthorized: Invalid Google ID token." }, 401);
    }

    let data;
    try {
      data = await tokenInfoRes.json();
    } catch {
      return c.json({ error: "Unauthorized: Malformed Google verification response." }, 401);
    }

    if (
      !data ||
      data.aud !== expectedClientId ||
      String(data.email_verified).toLowerCase() !== "true"
    ) {
      return c.json({ error: "Unauthorized: Google token audience or email verification check failed." }, 401);
    }

    verifiedEmailRaw = data.email || "";
    verifiedNameRaw = data.name || "";
  }

  const email = sanitizeEmail(verifiedEmailRaw);
  if (!email) {
    return c.json({ error: "Unauthorized: Verified email not present in Google profile." }, 401);
  }

  let user = await c.env.DB.prepare(
    "SELECT id, email, full_name, phone, role, created_at FROM users WHERE email = ?"
  )
    .bind(email)
    .first();

  if (!user) {
    const rawBirthDate = body?.date_of_birth ?? body?.birth_date ?? body?.birthDate;
    let safeBirthDate = "2000-01-01";
    if (rawBirthDate !== undefined && rawBirthDate !== null && String(rawBirthDate).trim() !== "") {
      const ageCheck = validateMinimumAge(String(rawBirthDate), 13);
      if (!ageCheck.valid) {
        return c.json({ error: "You must be at least 13 years old." }, 400);
      }
      safeBirthDate = ageCheck.normalizedBirthDate;
    }

    const requestedRole = body?.role === "owner" ? "owner" : "driver";
    const fullName = sanitizeText(verifiedNameRaw || email.split("@")[0] || "PARKIT User", 100);
    const userId = crypto.randomUUID();

    user = await insertUserSafely(c.env.DB, {
      id: userId,
      email,
      passwordHash: "GOOGLE_OAUTH",
      fullName: fullName || "PARKIT User",
      phone: null,
      role: requestedRole,
      dateOfBirth: safeBirthDate
    });
  }

  const token = await signJwt(
    { sub: user.id, email: user.email, role: user.role },
    c.env.JWT_SECRET
  );

  return c.json({ token, user: serializePublicUser(user) }, 200);
});

app.get("/api/auth/me", requireAuth, (c) => {
  return c.json({ user: serializePublicUser(c.get("user")) }, 200);
});

// =============================================================================
// LISTINGS ROUTES
// =============================================================================

app.get("/api/listings", async (c) => {
  const result = await c.env.DB.prepare(
    "SELECT id, host_id, title, address, lat, lng, hourly_rate, daily_rate, monthly_rate, parking_type, amenities, hours, image_url, is_active, created_at FROM listings WHERE is_active = 1 ORDER BY created_at DESC"
  ).all();

  const listings = Array.isArray(result?.results) ? result.results.map(parseListingRow) : [];
  return c.json({ listings }, 200);
});

app.post("/api/listings", requireAuth, async (c) => {
  const user = c.get("user");
  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const title = sanitizeText(body?.title, 120);
  const address = sanitizeText(body?.address, 240);
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  const hourlyRate = Number(body?.hourly_rate);
  const dailyRate = body?.daily_rate != null ? Number(body.daily_rate) : null;
  const monthlyRate = body?.monthly_rate != null ? Number(body.monthly_rate) : null;
  const parkingType = body?.parking_type ? sanitizeText(String(body.parking_type), 48) : "commercial";
  const imageUrl = body?.image_url ? sanitizeImageUrl(String(body.image_url)) : null;

  if (!title || !address) {
    return c.json({ error: "Title and address are required." }, 400);
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return c.json({ error: "Valid latitude and longitude coordinates are required." }, 400);
  }
  if (!Number.isFinite(hourlyRate) || hourlyRate < 1 || hourlyRate > 100000) {
    return c.json({ error: "hourly_rate must be between 1 and 100000." }, 400);
  }
  if (dailyRate !== null && (!Number.isFinite(dailyRate) || dailyRate < 1 || dailyRate > 500000)) {
    return c.json({ error: "Invalid daily_rate." }, 400);
  }
  if (monthlyRate !== null && (!Number.isFinite(monthlyRate) || monthlyRate < 1 || monthlyRate > 5000000)) {
    return c.json({ error: "Invalid monthly_rate." }, 400);
  }
  if (body?.image_url && !imageUrl) {
    return c.json({ error: "image_url must use https:// or /api/images/." }, 400);
  }

  const amenitiesJson = JSON.stringify(
    Array.isArray(body?.amenities)
      ? body.amenities.slice(0, 20).map((a) => sanitizeText(String(a), 60)).filter(Boolean)
      : []
  );
  const hoursJson = body?.hours ? JSON.stringify(body.hours) : null;
  const listingId = crypto.randomUUID();

  // Strictly assign host_id from authenticated JWT identity (ignores client-supplied host_id)
  await c.env.DB.prepare(
    `INSERT INTO listings (
      id, host_id, title, address, lat, lng, hourly_rate, daily_rate, monthly_rate,
      parking_type, amenities, hours, image_url, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  )
    .bind(
      listingId,
      user.id,
      title,
      address,
      lat,
      lng,
      hourlyRate,
      dailyRate,
      monthlyRate,
      parkingType,
      amenitiesJson,
      hoursJson,
      imageUrl
    )
    .run();

  const created = await c.env.DB.prepare("SELECT * FROM listings WHERE id = ?")
    .bind(listingId)
    .first();

  return c.json({ listing: parseListingRow(created) }, 201);
});

app.patch("/api/listings/:id", requireAuth, async (c) => {
  const user = c.get("user");
  const listingId = sanitizeText(c.req.param("id"), 96);

  const listing = await c.env.DB.prepare("SELECT * FROM listings WHERE id = ?")
    .bind(listingId)
    .first();

  if (!listing) {
    return c.json({ error: "Listing not found." }, 404);
  }
  if (listing.host_id !== user.id && user.role !== "admin") {
    return c.json({ error: "Forbidden: You can only update your own listings." }, 403);
  }

  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const nextHourly =
    body?.hourly_rate != null ? Number(body.hourly_rate) : Number(listing.hourly_rate);
  const nextDaily =
    body?.daily_rate !== undefined
      ? body.daily_rate === null
        ? null
        : Number(body.daily_rate)
      : listing.daily_rate;
  const nextMonthly =
    body?.monthly_rate !== undefined
      ? body.monthly_rate === null
        ? null
        : Number(body.monthly_rate)
      : listing.monthly_rate;
  const nextActive =
    body?.is_active !== undefined ? (body.is_active ? 1 : 0) : Number(listing.is_active ?? 1);
  const nextAmenities =
    Array.isArray(body?.amenities)
      ? JSON.stringify(body.amenities.slice(0, 20).map((a) => sanitizeText(String(a), 60)).filter(Boolean))
      : listing.amenities;
  const nextHours = body?.hours !== undefined ? JSON.stringify(body.hours) : listing.hours;

  if (!Number.isFinite(nextHourly) || nextHourly < 1 || nextHourly > 100000) {
    return c.json({ error: "Invalid hourly_rate." }, 400);
  }

  await c.env.DB.prepare(
    "UPDATE listings SET hourly_rate = ?, daily_rate = ?, monthly_rate = ?, is_active = ?, amenities = ?, hours = ? WHERE id = ? AND host_id = ?"
  )
    .bind(nextHourly, nextDaily, nextMonthly, nextActive, nextAmenities, nextHours, listingId, listing.host_id)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM listings WHERE id = ?")
    .bind(listingId)
    .first();

  return c.json({ listing: parseListingRow(updated) }, 200);
});

app.delete("/api/listings/:id", requireAuth, async (c) => {
  const user = c.get("user");
  const listingId = sanitizeText(c.req.param("id"), 96);

  const listing = await c.env.DB.prepare("SELECT id, host_id FROM listings WHERE id = ?")
    .bind(listingId)
    .first();

  if (!listing) {
    return c.json({ error: "Listing not found." }, 404);
  }

  if (listing.host_id !== user.id && user.role !== "admin") {
    return c.json({ error: "Forbidden: You can only delete your own listings." }, 403);
  }

  await c.env.DB.prepare("DELETE FROM listings WHERE id = ? AND host_id = ?")
    .bind(listingId, listing.host_id)
    .run();

  return c.json({ deleted: true, id: listingId }, 200);
});

// =============================================================================
// BOOKINGS ROUTES
// =============================================================================

app.get("/api/bookings", requireAuth, async (c) => {
  const user = c.get("user");
  const result = await c.env.DB.prepare(
    "SELECT * FROM bookings WHERE user_id = ? OR host_id = ? ORDER BY created_at DESC"
  )
    .bind(user.id, user.id)
    .all();

  const bookings = Array.isArray(result?.results)
    ? result.results.map((row) => parseBookingForActor(row, user.id))
    : [];

  return c.json({ bookings }, 200);
});

app.post("/api/bookings", requireAuth, async (c) => {
  const user = c.get("user");
  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const listingId = sanitizeText(body?.listing_id, 96);
  const rawStart = sanitizeText(body?.start_time, 64);
  const rawEnd = sanitizeText(body?.end_time, 64);
  const parsedWindow = parseBookingWindow(rawStart, rawEnd);

  if (!listingId || !parsedWindow || parsedWindow.durationHours <= 0 || parsedWindow.durationHours > 720) {
    return c.json({ error: "Valid listing_id, start_time, and end_time (start_time < end_time) are required." }, 400);
  }
  const { startNorm: startTime, endNorm: endTime, durationHours } = parsedWindow;

  const listing = await c.env.DB.prepare(
    "SELECT id, host_id, hourly_rate, daily_rate, monthly_rate, is_active FROM listings WHERE id = ?"
  )
    .bind(listingId)
    .first();

  if (!listing || Number(listing.is_active) !== 1) {
    return c.json({ error: "Listing not found or unavailable." }, 404);
  }

  // Server-authoritative total_price and CSPRNG 4-digit Gate PIN
  const plan = sanitizeText(String(body?.plan || "hourly").toLowerCase(), 16);
  let totalPrice;
  if (plan === "monthly" && listing.monthly_rate != null) {
    totalPrice = Number(listing.monthly_rate);
  } else if (plan === "daily" && listing.daily_rate != null) {
    totalPrice = Number(listing.daily_rate);
  } else {
    totalPrice = Math.round(Number(listing.hourly_rate) * Math.max(0.5, durationHours) * 100) / 100;
  }

  const bookingId = crypto.randomUUID();
  const gatePin = generateGatePin();

  // Atomic batch: conditionally insert ONLY if active listing exists and zero non-cancelled overlaps exist
  const insertStmt = c.env.DB.prepare(
    `INSERT INTO bookings (
      id, listing_id, user_id, host_id, start_time, end_time,
      total_price, gate_pin, status, payment_status
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'pending'
    WHERE EXISTS (
      SELECT 1 FROM listings WHERE id = ? AND is_active = 1
    )
    AND NOT EXISTS (
      SELECT 1 FROM bookings
      WHERE listing_id = ?
        AND COALESCE(status, 'confirmed') != 'cancelled'
        AND start_time < ?
        AND end_time > ?
    )`
  ).bind(
    bookingId,
    listing.id,
    user.id,
    listing.host_id,
    startTime,
    endTime,
    totalPrice,
    gatePin,
    listing.id,
    listing.id,
    endTime,
    startTime
  );

  const fetchStmt = c.env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId);
  const batchResults = await c.env.DB.batch([insertStmt, fetchStmt]);
  const insertedRow = batchResults?.[1]?.results?.[0] || null;

  if (!insertedRow) {
    return c.json(
      { error: "Double-booking prevented: This parking space is already booked during the selected window." },
      409
    );
  }

  return c.json({ booking: parseBookingForActor(insertedRow, user.id) }, 201);
});

app.post("/api/bookings/:id/verify-pin", requireAuth, async (c) => {
  const user = c.get("user");
  const bookingId = sanitizeText(c.req.param("id"), 96);

  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const enteredPin = sanitizeText(String(body?.pin ?? body?.gate_pin ?? ""), 8).trim();
  if (!/^\d{4}$/.test(enteredPin)) {
    return c.json({ error: "A valid 4-digit PIN is required." }, 400);
  }

  const booking = await c.env.DB.prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(bookingId)
    .first();

  if (!booking) {
    return c.json({ error: "Booking not found." }, 404);
  }

  if (booking.host_id !== user.id && user.role !== "admin") {
    return c.json({ error: "Forbidden: Only the listing host can verify Gate PIN check-in." }, 403);
  }

  if (booking.status === "cancelled") {
    return c.json({ error: "Cannot check in a cancelled booking." }, 400);
  }

  if (booking.status === "checked_in") {
    return c.json(
      {
        verified: true,
        booking: { ...parseBookingForActor(booking, "__host_view__"), gate_pin: undefined }
      },
      200
    );
  }

  if (!constantTimeEqual(enteredPin, String(booking.gate_pin || "").trim())) {
    return c.json({ error: "Invalid Gate PIN." }, 401);
  }

  await c.env.DB.prepare(
    "UPDATE bookings SET status = 'checked_in', payment_status = 'paid', checked_in_at = CURRENT_TIMESTAMP WHERE id = ? AND host_id = ?"
  )
    .bind(bookingId, booking.host_id)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(bookingId)
    .first();

  const sanitizedBooking = parseBookingForActor(updated, "__host_view__");
  delete sanitizedBooking.gate_pin;

  return c.json({ verified: true, booking: sanitizedBooking }, 200);
});

app.post("/api/bookings/verify-pin-by-code", requireAuth, async (c) => {
  const user = c.get("user");
  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const enteredPin = sanitizeText(String(body?.pin ?? body?.gate_pin ?? ""), 8).trim();
  if (!/^\d{4}$/.test(enteredPin)) {
    return c.json({ error: "No active booking matches that PIN." }, 401);
  }

  const candidates = await c.env.DB.prepare(
    "SELECT * FROM bookings WHERE host_id = ? AND COALESCE(status, 'confirmed') NOT IN ('checked_in', 'cancelled') ORDER BY created_at DESC"
  )
    .bind(user.id)
    .all();

  const rows = Array.isArray(candidates?.results) ? candidates.results : [];
  const matched = rows.find((row) => constantTimeEqual(enteredPin, String(row.gate_pin || "").trim()));
  if (!matched) {
    return c.json({ error: "No active booking matches that PIN." }, 401);
  }

  await c.env.DB.prepare(
    "UPDATE bookings SET status = 'checked_in', payment_status = 'paid', checked_in_at = CURRENT_TIMESTAMP WHERE id = ? AND host_id = ?"
  )
    .bind(matched.id, matched.host_id)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(matched.id)
    .first();

  const sanitizedBooking = parseBookingForActor(updated, "__host_view__");
  delete sanitizedBooking.gate_pin;

  return c.json({ verified: true, booking: sanitizedBooking }, 200);
});

app.post("/api/bookings/:id/cancel", requireAuth, async (c) => {
  const user = c.get("user");
  const bookingId = sanitizeText(c.req.param("id"), 96);

  const booking = await c.env.DB.prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(bookingId)
    .first();

  if (!booking) {
    return c.json({ error: "Booking not found." }, 404);
  }

  if (booking.user_id !== user.id && booking.host_id !== user.id && user.role !== "admin") {
    return c.json({ error: "Forbidden: You can only cancel your own bookings." }, 403);
  }

  if (booking.status === "checked_in") {
    return c.json({ error: "Checked-in bookings cannot be cancelled." }, 400);
  }

  await c.env.DB.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?")
    .bind(bookingId)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(bookingId)
    .first();

  return c.json({ booking: parseBookingForActor(updated, user.id) }, 200);
});

// =============================================================================
// R2 IMAGE UPLOAD & SERVING ROUTES
// =============================================================================

app.post("/api/upload", requireAuth, async (c) => {
  const user = c.get("user");
  if (!c.env?.IMAGES) {
    return c.json({ error: "Image storage bucket is not configured." }, 503);
  }

  let formData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ error: "multipart/form-data payload with an image file is required." }, 400);
  }

  const file = formData.get("file") || formData.get("image");
  if (!file || typeof file.arrayBuffer !== "function") {
    return c.json({ error: "Image file field ('file' or 'image') is required." }, 400);
  }

  if (typeof file.size === "number" && file.size > MAX_UPLOAD_BYTES) {
    return c.json({ error: "Image file exceeds maximum allowed size of 5 MB." }, 413);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) {
    return c.json({ error: "Image file must be between 1 byte and 5 MB." }, 400);
  }

  // Validate exact magic bytes (rejects SVG/HTML XSS and spoofed MIME types)
  const detected = detectSafeImageType(bytes);
  if (!detected) {
    return c.json({ error: "Unsupported image format. Only PNG, JPEG, and WebP are permitted." }, 415);
  }

  const key = `img-${crypto.randomUUID()}.${detected.ext}`;
  await c.env.IMAGES.put(key, bytes, {
    httpMetadata: {
      contentType: detected.mime
    },
    customMetadata: {
      uploadedBy: user.id
    }
  });

  return c.json({ key, url: `/api/images/${key}` }, 201);
});

app.get("/api/images/:key", async (c) => {
  if (!c.env?.IMAGES) {
    return c.json({ error: "Image storage bucket is not configured." }, 503);
  }

  const key = c.req.param("key") || "";
  if (!IMAGE_KEY_REGEX.test(key)) {
    return c.json({ error: "Invalid image key." }, 400);
  }

  const object = await c.env.IMAGES.get(key);
  if (!object) {
    return c.json({ error: "Image not found." }, 404);
  }

  const headers = new Headers();
  headers.set("Content-Type", object.httpMetadata?.contentType || "application/octet-stream");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "default-src 'none'");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");

  return new Response(object.body, { status: 200, headers });
});

export default app;
