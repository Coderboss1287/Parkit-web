/**
 * PARKIT — Cloudflare Worker API Client
 * Communicates with the Hono + D1 + R2 Worker backend via Bearer JWT auth.
 */

import {
  sanitizeText,
  sanitizeImageUrl,
  sanitizePhone,
  isValidOptionalPhone,
  clampNumber,
  isValidCoordinate,
  enforceActionCooldown,
  validateMinimumAge,
  maskPhoneNumber
} from "../utils/security";
import { getGlobalSpatialIndex } from "../utils/spatialSearch";

const TOKEN_STORAGE_KEY = "parkit_token";
const DEFAULT_WORKER_URL = "<YOUR_WORKER_URL>";
const RAW_ENV_URL =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL) ||
  DEFAULT_WORKER_URL;

export const API_BASE_URL = String(RAW_ENV_URL).trim().replace(/\/+$/, "");

export const isApiConfigured = Boolean(
  API_BASE_URL &&
    API_BASE_URL !== DEFAULT_WORKER_URL &&
    (/^https?:\/\//i.test(API_BASE_URL) || API_BASE_URL.startsWith("/"))
);

export function getStoredToken() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {}
}

export function clearStoredToken() {
  setStoredToken(null);
}

export class ApiError extends Error {
  constructor(message, status = 500, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export async function request(path, options = {}) {
  const { headers: customHeaders = {}, body, ...restOptions } = options;
  const token = getStoredToken();
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  const headers = {
    ...customHeaders
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (body !== undefined && !isFormData && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const targetUrl = path.startsWith("http") ? path : `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const response = await fetch(targetUrl, {
    ...restOptions,
    headers,
    body: body !== undefined && !isFormData && typeof body !== "string" ? JSON.stringify(body) : body
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data?.error ||
      data?.detail ||
      data?.message ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, data);
  }

  return data;
}

function resolveWorkerImageUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return sanitizeImageUrl("");
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("/api/images/") && isApiConfigured) {
    return `${API_BASE_URL}${trimmed}`;
  }
  return sanitizeImageUrl(trimmed);
}

function normalizeListingRow(row) {
  if (!row) return null;
  const lat = isValidCoordinate(row.lat, row.lng) ? Number(row.lat) : 19.076;
  const lng = isValidCoordinate(row.lat, row.lng) ? Number(row.lng) : 72.8777;
  const hoursMeta = row.hours && typeof row.hours === "object" ? row.hours : {};
  const amenitiesList = Array.isArray(row.amenities) ? row.amenities : [];
  const lowerAmenities = amenitiesList.map((a) => String(a).toLowerCase());
  const resolvedOwnerId = row.host_id ?? row.hostId ?? row.ownerId ?? null;
  const ownerName = sanitizeText(hoursMeta.ownerName || "Verified Host", { maxLength: 80 });
  const maskedPhone = maskPhoneNumber(hoursMeta.ownerMaskedPhone || "+91 98200 •••••");
  const normalizedImg = resolveWorkerImageUrl(row.image_url ?? row.image);

  return {
    id: String(row.id),
    ownerId: resolvedOwnerId,
    hostId: resolvedOwnerId,
    userId: resolvedOwnerId,
    title: sanitizeText(row.title || "Verified Parking Spot", { maxLength: 100 }),
    category: sanitizeText(row.parking_type || hoursMeta.category || "commercial", { maxLength: 32 }),
    locality: sanitizeText(hoursMeta.locality || row.address || "Mumbai", { maxLength: 120 }),
    address: sanitizeText(row.address || "Mumbai, India", { maxLength: 200 }),
    lat,
    lng,
    latitude: lat,
    longitude: lng,
    hourlyPrice: Number(row.hourly_rate ?? 50),
    dailyPrice: row.daily_rate != null ? Number(row.daily_rate) : Math.round(Number(row.hourly_rate ?? 50) * 8),
    monthlyPrice: row.monthly_rate != null ? Number(row.monthly_rate) : Math.round(Number(row.hourly_rate ?? 50) * 120),
    vehicleTypes: Array.isArray(hoursMeta.vehicleTypes)
      ? hoursMeta.vehicleTypes
      : ["four_wheeler", "suv", "two_wheeler"],
    isCovered: lowerAmenities.some((a) => a.includes("covered") || a.includes("canopy")),
    hasCCTV: lowerAmenities.some((a) => a.includes("cctv") || a.includes("camera")),
    hasSecurity: lowerAmenities.some((a) => a.includes("security") || a.includes("guard")),
    hasEVCharging: lowerAmenities.some((a) => a.includes("ev") || a.includes("charging")),
    hasValet: lowerAmenities.some((a) => a.includes("valet")),
    isAvailable: row.is_active !== 0 && row.is_active !== false,
    status: row.is_active === 0 || row.is_active === false ? "inactive" : "active",
    rating: 4.8,
    reviewCount: 1,
    image: normalizedImg,
    images: [normalizedImg],
    amenities: amenitiesList,
    description: sanitizeText(hoursMeta.description || "Verified parking spot listed on PARKIT.", { maxLength: 500 }),
    schedule: {
      openTime: hoursMeta.openTime || "08:00",
      closeTime: hoursMeta.closeTime || "22:00",
      recurringDays: Array.isArray(hoursMeta.recurringDays)
        ? hoursMeta.recurringDays
        : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      blockedDates: Array.isArray(hoursMeta.blockedDates) ? hoursMeta.blockedDates : [],
      blockedSlots: Array.isArray(hoursMeta.blockedSlots) ? hoursMeta.blockedSlots : [],
      spatialCell: hoursMeta.spatialCell || getGlobalSpatialIndex(lat, lng)
    },
    owner: {
      id: resolvedOwnerId,
      name: ownerName,
      type: "Verified Owner",
      phone: maskedPhone,
      maskedPhone,
      verified: true,
      responseRate: "98%",
      responseTime: "< 5 mins"
    },
    createdAt: row.created_at || new Date().toISOString()
  };
}

function normalizeBookingRow(row, listingLookup = null) {
  if (!row) return null;
  const startRaw = String(row.start_time || "");
  const endRaw = String(row.end_time || "");

  let dateStr = row.date || new Date().toISOString().split("T")[0];
  let startClock = startRaw;
  let endClock = endRaw;

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(startRaw)) {
    dateStr = startRaw.slice(0, 10);
    startClock = startRaw.slice(11, 16);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(endRaw)) {
    endClock = endRaw.slice(11, 16);
  }

  let durationHours = 1;
  const t1 = Date.parse(startRaw);
  const t2 = Date.parse(endRaw);
  if (Number.isFinite(t1) && Number.isFinite(t2) && t2 > t1) {
    durationHours = Math.max(0.5, Number(((t2 - t1) / 3_600_000).toFixed(2)));
  }

  const matchedListing =
    listingLookup && typeof listingLookup.get === "function"
      ? listingLookup.get(String(row.listing_id))
      : null;

  const pin = row.gate_pin ? String(row.gate_pin) : null;
  const totalAmount = Number(row.total_price ?? row.total_amount ?? 0);

  return {
    id: String(row.id),
    userId: row.user_id || null,
    hostId: row.host_id || matchedListing?.hostId || null,
    ownerId: row.host_id || matchedListing?.ownerId || null,
    listingId: String(row.listing_id),
    spotId: String(row.listing_id),
    listingTitle: matchedListing?.title || "Parking Space",
    spotTitle: matchedListing?.title || "Parking Space",
    address: matchedListing?.address || "",
    category: matchedListing?.category || "commercial",
    date: dateStr,
    startTime: startClock,
    endTime: endClock,
    durationHours,
    totalAmount,
    totalPrice: totalAmount,
    gatePin: pin,
    pinCode: pin,
    status: row.status || "confirmed",
    paymentMethod: row.payment_method || "pay_at_location",
    paymentStatus: row.payment_status || "pending",
    checkedInAt: row.checked_in_at || null,
    createdAt: row.created_at || new Date().toISOString(),
    qrCode: `PKT-${String(row.id).slice(0, 8).toUpperCase()}-CONFIRMED`
  };
}

export async function signup({ fullName, name, email, birthDate, mobileNumber, phone, password, confirmPassword, role = "driver" }) {
  enforceActionCooldown("auth_signup", 1500);

  const ageCheck = validateMinimumAge(birthDate, 13);
  if (!ageCheck.valid) {
    throw new Error(ageCheck.message);
  }

  const cleanName = sanitizeText(fullName ?? name, { maxLength: 80 });
  const cleanEmail = sanitizeText(email, { maxLength: 254 }).toLowerCase();
  const cleanPhone = mobileNumber || phone ? sanitizePhone(mobileNumber || phone) : null;
  const cleanRole = role === "owner" ? "owner" : "driver";

  if (!cleanName || cleanName.length < 2) {
    throw new Error("Please enter your full name (at least 2 characters).");
  }
  if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (cleanPhone && !isValidOptionalPhone(cleanPhone)) {
    throw new Error("Please enter a valid mobile number (7 to 15 digits).");
  }
  if (!password || typeof password !== "string" || password.length < 6 || password.length > 128) {
    throw new Error("Password must be between 6 and 128 characters.");
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    throw new Error("Passwords do not match. Please ensure both fields are identical.");
  }

  const data = await request("/api/auth/signup", {
    method: "POST",
    body: {
      email: cleanEmail,
      password,
      full_name: cleanName,
      phone: cleanPhone,
      role: cleanRole,
      birth_date: ageCheck.normalizedBirthDate
    }
  });

  if (data?.token) {
    setStoredToken(data.token);
  }
  return data;
}

export async function login(email, password) {
  enforceActionCooldown("auth_signin", 1500);
  const cleanEmail = sanitizeText(email, { maxLength: 254 }).toLowerCase();
  if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (!password || typeof password !== "string" || password.length > 128) {
    throw new Error("Password is required to log in.");
  }

  const data = await request("/api/auth/login", {
    method: "POST",
    body: { email: cleanEmail, password }
  });

  if (data?.token) {
    setStoredToken(data.token);
  }
  return data;
}

export async function googleAuth({
  access_token,
  credential,
  role = "driver",
  date_of_birth,
  birthDate
} = {}) {
  const accessTokenStr = typeof access_token === "string" ? access_token.trim() : "";
  const credentialStr = typeof credential === "string" ? credential.trim() : "";
  if (!accessTokenStr && !credentialStr) {
    throw new Error("Missing Google sign-in token.");
  }

  const rawDob = date_of_birth ?? birthDate;
  let cleanDob;
  if (rawDob !== undefined && rawDob !== null && String(rawDob).trim() !== "") {
    const ageCheck = validateMinimumAge(String(rawDob), 13);
    if (!ageCheck.valid) {
      throw new Error(ageCheck.message);
    }
    cleanDob = ageCheck.normalizedBirthDate;
  }

  const data = await request("/api/auth/google", {
    method: "POST",
    body: {
      ...(accessTokenStr ? { access_token: accessTokenStr } : { credential: credentialStr }),
      role: role === "owner" ? "owner" : "driver",
      ...(cleanDob ? { date_of_birth: cleanDob } : {})
    }
  });

  if (data?.token) {
    setStoredToken(data.token);
  }
  return data;
}

export async function getMe() {
  return request("/api/auth/me", { method: "GET" });
}

export function logout() {
  clearStoredToken();
}

export async function getListings() {
  const data = await request("/api/listings", { method: "GET" });
  const rows = Array.isArray(data?.listings) ? data.listings : [];
  return rows.map(normalizeListingRow).filter(Boolean);
}

export async function createListing(listingData, userProfile = null) {
  const parsedLat = parseFloat(listingData.latitude ?? listingData.lat);
  const parsedLng = parseFloat(listingData.longitude ?? listingData.lng);
  if (!isValidCoordinate(parsedLat, parsedLng)) {
    throw new Error("Invalid geographic coordinates provided.");
  }

  const amenities = [];
  if (listingData.isCovered) amenities.push("Covered Canopy");
  if (listingData.hasCCTV) amenities.push("CCTV Surveillance");
  if (listingData.hasSecurity) amenities.push("24/7 Security");
  if (listingData.hasEVCharging) amenities.push("EV Charging");
  if (listingData.hasValet) amenities.push("Valet Service");
  if (Array.isArray(listingData.amenities)) {
    listingData.amenities.forEach((item) => {
      const clean = sanitizeText(String(item), { maxLength: 60 });
      if (clean && !amenities.includes(clean)) amenities.push(clean);
    });
  }

  const hoursMeta = {
    openTime: listingData.schedule?.openTime || "08:00",
    closeTime: listingData.schedule?.closeTime || "22:00",
    recurringDays: listingData.schedule?.recurringDays || [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday"
    ],
    blockedDates: listingData.schedule?.blockedDates || [],
    blockedSlots: listingData.schedule?.blockedSlots || [],
    locality: sanitizeText(listingData.locality || "", { maxLength: 120 }),
    description: sanitizeText(listingData.description || "", { maxLength: 500 }),
    category: sanitizeText(listingData.category || "commercial", { maxLength: 32 }),
    vehicleTypes: Array.isArray(listingData.vehicleTypes)
      ? listingData.vehicleTypes
      : ["four_wheeler", "suv", "two_wheeler"],
    ownerName: sanitizeText(userProfile?.name || "Verified Host", { maxLength: 80 }),
    ownerMaskedPhone: maskPhoneNumber(userProfile?.phone)
  };

  const payload = {
    title: sanitizeText(listingData.title, { maxLength: 120 }),
    address: sanitizeText(listingData.address, { maxLength: 240 }),
    lat: Number(parsedLat.toFixed(6)),
    lng: Number(parsedLng.toFixed(6)),
    hourly_rate: clampNumber(listingData.hourlyPrice ?? listingData.hourlyRate, 20, 50000, 50),
    daily_rate: listingData.dailyPrice ? clampNumber(listingData.dailyPrice, 150, 500000, 400) : null,
    monthly_rate: listingData.monthlyPrice ? clampNumber(listingData.monthlyPrice, 1000, 5000000, 5000) : null,
    parking_type: sanitizeText(listingData.category || "commercial", { maxLength: 48 }),
    amenities,
    hours: hoursMeta,
    image_url: listingData.imageUrl || listingData.image ? sanitizeImageUrl(listingData.imageUrl || listingData.image) : null
  };

  const data = await request("/api/listings", { method: "POST", body: payload });
  return normalizeListingRow(data?.listing);
}

export async function updateListing(id, updatedFields) {
  const payload = {};
  if (updatedFields.hourlyPrice !== undefined || updatedFields.hourlyRate !== undefined) {
    payload.hourly_rate = clampNumber(updatedFields.hourlyPrice ?? updatedFields.hourlyRate, 20, 50000, 50);
  }
  if (updatedFields.dailyPrice !== undefined || updatedFields.dailyRate !== undefined) {
    payload.daily_rate = clampNumber(updatedFields.dailyPrice ?? updatedFields.dailyRate, 150, 500000, 400);
  }
  if (updatedFields.monthlyPrice !== undefined || updatedFields.monthlyRate !== undefined) {
    payload.monthly_rate = clampNumber(updatedFields.monthlyPrice ?? updatedFields.monthlyRate, 1000, 5000000, 5000);
  }
  if (updatedFields.isAvailable !== undefined) {
    payload.is_active = Boolean(updatedFields.isAvailable);
  }
  if (updatedFields.amenities !== undefined) {
    payload.amenities = updatedFields.amenities;
  }
  if (updatedFields.schedule !== undefined) {
    payload.hours = updatedFields.schedule;
  }

  const data = await request(`/api/listings/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: payload
  });
  return normalizeListingRow(data?.listing);
}

export async function deleteListing(id) {
  return request(`/api/listings/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function getBookings(listingLookup = null) {
  const data = await request("/api/bookings", { method: "GET" });
  const rows = Array.isArray(data?.bookings) ? data.bookings : [];
  return rows.map((row) => normalizeBookingRow(row, listingLookup)).filter(Boolean);
}

export async function createBooking(bookingData, listingLookup = null) {
  const bookingDate = sanitizeText(bookingData.date || new Date().toISOString().split("T")[0], { maxLength: 16 });
  const startClock = sanitizeText(bookingData.startTime || "10:00", { maxLength: 8 });
  const endClock = sanitizeText(bookingData.endTime || "12:00", { maxLength: 8 });

  const startIso = /^\d{4}-\d{2}-\d{2}T/.test(startClock)
    ? startClock
    : `${bookingDate}T${startClock}:00Z`;
  const endIso = /^\d{4}-\d{2}-\d{2}T/.test(endClock)
    ? endClock
    : `${bookingDate}T${endClock}:00Z`;

  const data = await request("/api/bookings", {
    method: "POST",
    body: {
      listing_id: String(bookingData.listingId || bookingData.spotId),
      start_time: startIso,
      end_time: endIso,
      plan: bookingData.rentalMode || bookingData.rentalPlan || "hourly"
    }
  });

  const normalized = normalizeBookingRow(data?.booking, listingLookup);
  if (!normalized) return null;
  return {
    ...normalized,
    listingTitle: bookingData.listingTitle || normalized.listingTitle,
    spotTitle: bookingData.listingTitle || normalized.spotTitle,
    address: bookingData.address || normalized.address,
    category: bookingData.category || normalized.category,
    vehicleType: bookingData.vehicleType || "four_wheeler",
    vehicleNumber: bookingData.vehicleNumber || "",
    paymentMethod: bookingData.paymentMethod || normalized.paymentMethod
  };
}

export async function cancelBooking(id) {
  const data = await request(`/api/bookings/${encodeURIComponent(id)}/cancel`, {
    method: "POST"
  });
  return normalizeBookingRow(data?.booking);
}

export async function verifyGatePin(bookingId, pin) {
  const cleanPin = sanitizeText(String(pin || ""), { maxLength: 8 }).trim();
  const data = await request(`/api/bookings/${encodeURIComponent(bookingId)}/verify-pin`, {
    method: "POST",
    body: { pin: cleanPin }
  });
  return {
    verified: Boolean(data?.verified),
    booking: normalizeBookingRow(data?.booking)
  };
}

export async function verifyHostGatePinByCode(pin, listingLookup = null) {
  const cleanPin = sanitizeText(String(pin || ""), { maxLength: 8 }).trim();
  const data = await request("/api/bookings/verify-pin-by-code", {
    method: "POST",
    body: { pin: cleanPin }
  });
  return {
    verified: Boolean(data?.verified),
    booking: normalizeBookingRow(data?.booking, listingLookup)
  };
}

export async function uploadImage(file) {
  const formData = new FormData();
  formData.append("file", file);
  const data = await request("/api/upload", {
    method: "POST",
    body: formData
  });
  return {
    ...data,
    url: resolveWorkerImageUrl(data?.url)
  };
}

export const apiClient = {
  API_BASE_URL,
  isApiConfigured,
  getStoredToken,
  setStoredToken,
  clearStoredToken,
  request,
  signup,
  login,
  googleAuth,
  getMe,
  logout,
  getListings,
  createListing,
  updateListing,
  deleteListing,
  getBookings,
  createBooking,
  cancelBooking,
  verifyGatePin,
  verifyHostGatePinByCode,
  uploadImage
};

export default apiClient;
