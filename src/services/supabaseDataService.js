/**
 * PARKIT — Supabase PostgreSQL Data Service (100% Free Architecture)
 * Provides direct, persistent access to Listings, Bookings, Messages,
 * and Atomic Slot Concurrency via Supabase PostgREST & Stored Procedures.
 */

import { supabase, isSupabaseConfigured, safeInsert } from "../lib/supabase";
import {
  getGlobalSpatialIndex,
  calculateHaversineDistanceKm
} from "../utils/spatialSearch";
import {
  sanitizeText,
  sanitizeImageUrl,
  sanitizeVehiclePlate,
  isValidCoordinate,
  clampNumber,
  generateSecureGatePin,
  maskPhoneNumber
} from "../utils/security";

const AMENITY_TAG_MAP = [
  { key: "isCovered", label: "Covered Canopy", match: ["covered", "canopy", "roof"] },
  { key: "hasCCTV", label: "CCTV Surveillance", match: ["cctv", "camera"] },
  { key: "hasSecurity", label: "24/7 Security", match: ["security", "guard"] },
  { key: "hasEVCharging", label: "EV Charging", match: ["ev", "charging", "charger"] },
  { key: "hasValet", label: "Valet Available", match: ["valet"] }
];

function extractCityFromLocality(locality, explicitCity = "") {
  const cleanExplicit = sanitizeText(explicitCity || "", { maxLength: 80 });
  if (cleanExplicit) return cleanExplicit;
  const cleanLoc = sanitizeText(locality || "", { maxLength: 120 });
  if (!cleanLoc) return "India";
  const parts = cleanLoc
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : parts[0];
}

function buildListingAmenities(listingData = {}) {
  if (Array.isArray(listingData.amenities) && listingData.amenities.length > 0) {
    return listingData.amenities
      .map((a) => sanitizeText(String(a || ""), { maxLength: 60 }))
      .filter(Boolean);
  }
  const tags = [];
  AMENITY_TAG_MAP.forEach(({ key, label }) => {
    if (listingData[key]) tags.push(label);
  });
  return tags;
}

function hasAmenityMatch(amenitiesList, matchTokens) {
  if (!Array.isArray(amenitiesList)) return false;
  return amenitiesList.some((item) => {
    const lower = String(item || "").toLowerCase();
    return matchTokens.some((tok) => lower.includes(tok));
  });
}

function buildListingFeatures({ schedule = {}, ownerName = "", ownerPhone = "", spatialCell = null, existingFeatures = [] } = {}) {
  const userFeatures = Array.isArray(existingFeatures)
    ? existingFeatures.filter((f) => typeof f === "string" && !f.startsWith("__meta:"))
    : [];

  const next = [...userFeatures];
  const openTime = sanitizeText(schedule.openTime || "08:00", { maxLength: 10 });
  const closeTime = sanitizeText(schedule.closeTime || "22:00", { maxLength: 10 });
  next.push(`__meta:open:${openTime}`);
  next.push(`__meta:close:${closeTime}`);

  if (Array.isArray(schedule.recurringDays) && schedule.recurringDays.length > 0) {
    next.push(`__meta:days:${schedule.recurringDays.map((d) => sanitizeText(d, { maxLength: 20 })).filter(Boolean).join("|")}`);
  }
  if (Array.isArray(schedule.blockedDates) && schedule.blockedDates.length > 0) {
    next.push(`__meta:blocked_dates:${schedule.blockedDates.map((d) => sanitizeText(d, { maxLength: 20 })).filter(Boolean).join("|")}`);
  }
  if (Array.isArray(schedule.blockedSlots) && schedule.blockedSlots.length > 0) {
    next.push(`__meta:blocked_slots:${schedule.blockedSlots.map((s) => sanitizeText(s, { maxLength: 20 })).filter(Boolean).join("|")}`);
  }
  if (ownerName) {
    next.push(`__meta:owner_name:${sanitizeText(ownerName, { maxLength: 80 })}`);
  }
  if (ownerPhone) {
    next.push(`__meta:owner_phone:${sanitizeText(maskPhoneNumber(ownerPhone), { maxLength: 32 })}`);
  }
  if (spatialCell?.cellId) {
    next.push(`__meta:spatial_cell:${sanitizeText(spatialCell.cellId, { maxLength: 64 })}`);
  }
  return next;
}

function parseListingMetadata(row, lat, lng) {
  const features = Array.isArray(row.features) ? row.features : [];
  const metaMap = {};
  const visibleFeatures = [];

  features.forEach((entry) => {
    const str = String(entry || "");
    if (str.startsWith("__meta:")) {
      const rest = str.slice("__meta:".length);
      const sepIdx = rest.indexOf(":");
      if (sepIdx > 0) {
        metaMap[rest.slice(0, sepIdx)] = rest.slice(sepIdx + 1);
      }
    } else if (str.trim()) {
      visibleFeatures.push(str);
    }
  });

  const baseSchedule = row.schedule && typeof row.schedule === "object" ? row.schedule : {};
  const schedule = {
    openTime: baseSchedule.openTime || metaMap.open || "08:00",
    closeTime: baseSchedule.closeTime || metaMap.close || "22:00",
    recurringDays: Array.isArray(baseSchedule.recurringDays)
      ? baseSchedule.recurringDays
      : metaMap.days
        ? metaMap.days.split("|").filter(Boolean)
        : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    blockedDates: Array.isArray(baseSchedule.blockedDates)
      ? baseSchedule.blockedDates
      : metaMap.blocked_dates
        ? metaMap.blocked_dates.split("|").filter(Boolean)
        : [],
    blockedSlots: Array.isArray(baseSchedule.blockedSlots)
      ? baseSchedule.blockedSlots
      : metaMap.blocked_slots
        ? metaMap.blocked_slots.split("|").filter(Boolean)
        : [],
    spatialCell:
      baseSchedule.spatialCell ||
      (metaMap.spatial_cell ? { cellId: metaMap.spatial_cell, lat, lng } : getGlobalSpatialIndex(lat, lng))
  };

  const resolvedOwnerId = row.host_id ?? row.user_id ?? row.owner_id ?? null;
  const rawOwner = row.owner && typeof row.owner === "object" ? row.owner : null;
  const ownerName = sanitizeText(rawOwner?.name || metaMap.owner_name || "Verified Host", { maxLength: 80 });
  const rawPhone = sanitizeText(rawOwner?.phone || metaMap.owner_phone || "+91 98200 •••••", { maxLength: 32 });
  const maskedPhone = maskPhoneNumber(rawPhone);
  const owner = rawOwner
    ? { ...rawOwner, phone: maskedPhone, maskedPhone }
    : {
        id: resolvedOwnerId,
        name: ownerName,
        type: "Verified Owner",
        phone: maskedPhone,
        maskedPhone,
    verified: true,
    responseRate: "100%",
    responseTime: "< 5 mins"
  };

  return { schedule, owner, visibleFeatures, resolvedOwnerId };
}

function computeEndTimeFromStartAndDuration(startTime = "10:00", durationHours = 1, explicitEndTime = null, rentalMode = "hourly") {
  if (explicitEndTime && /^\d{2}:\d{2}$/.test(String(explicitEndTime))) {
    return String(explicitEndTime);
  }
  const mode = String(rentalMode || "hourly").toLowerCase();
  const hrs = Number(durationHours) || 1;
  if (mode === "daily" || mode === "monthly" || hrs >= 24) {
    return "23:59";
  }
  const parts = String(startTime || "10:00").split(":");
  const startH = Number.parseInt(parts[0], 10);
  const startM = /^\d{2}$/.test(parts[1] || "") ? parts[1] : "00";
  const safeH = Number.isFinite(startH) ? startH : 10;
  const endH = Math.min(23, safeH + Math.max(1, Math.ceil(hrs)));
  return `${String(endH).padStart(2, "0")}:${startM}`;
}

function normalizeListingRecord(row) {
  if (!row) return null;
  const lat = isValidCoordinate(row.lat, row.lng) ? parseFloat(row.lat) : 19.0760;
  const lng = isValidCoordinate(row.lat, row.lng) ? parseFloat(row.lng) : 72.8777;
  const { schedule, owner, visibleFeatures, resolvedOwnerId } = parseListingMetadata(row, lat, lng);

  const amenitiesList = Array.isArray(row.amenities) ? row.amenities : [];
  const rawImage = row.image_url ?? row.image;
  const normalizedImage = sanitizeImageUrl(rawImage);
  const hourlyPrice = Number(row.hourly_rate ?? row.hourly_price ?? row.hourlyPrice ?? 50);
  const dailyPriceRaw = row.daily_rate ?? row.daily_price ?? row.dailyPrice;
  const monthlyPriceRaw = row.monthly_rate ?? row.monthly_price ?? row.monthlyPrice;

  return {
    id: row.id,
    title: sanitizeText(row.title || "", { maxLength: 100 }),
    category: row.category || row.parking_type || "commercial",
    parkingType: row.parking_type || row.category || "commercial",
    city: sanitizeText(row.city || extractCityFromLocality(row.locality), { maxLength: 80 }),
    locality: sanitizeText(row.locality || row.city || "India", { maxLength: 120 }),
    address: sanitizeText(row.address || "", { maxLength: 200 }),
    lat,
    lng,
    latitude: lat,
    longitude: lng,
    spatialCell: schedule.spatialCell || getGlobalSpatialIndex(lat, lng),
    hourlyPrice,
    dailyPrice: dailyPriceRaw !== undefined && dailyPriceRaw !== null ? Number(dailyPriceRaw) : undefined,
    monthlyPrice: monthlyPriceRaw !== undefined && monthlyPriceRaw !== null ? Number(monthlyPriceRaw) : undefined,
    vehicleTypes: Array.isArray(row.vehicle_types)
      ? row.vehicle_types
      : Array.isArray(row.vehicleTypes)
        ? row.vehicleTypes
        : ["four_wheeler", "suv"],
    amenities: amenitiesList,
    features: visibleFeatures,
    isCovered:
      row.is_covered !== undefined
        ? Boolean(row.is_covered)
        : row.isCovered !== undefined
          ? Boolean(row.isCovered)
          : hasAmenityMatch(amenitiesList, ["covered", "canopy", "roof"]),
    hasCCTV:
      row.has_cctv !== undefined
        ? Boolean(row.has_cctv)
        : row.hasCCTV !== undefined
          ? Boolean(row.hasCCTV)
          : hasAmenityMatch(amenitiesList, ["cctv", "camera"]),
    hasSecurity:
      row.has_security !== undefined
        ? Boolean(row.has_security)
        : row.hasSecurity !== undefined
          ? Boolean(row.hasSecurity)
          : hasAmenityMatch(amenitiesList, ["security", "guard"]),
    hasEVCharging:
      row.has_ev_charging !== undefined
        ? Boolean(row.has_ev_charging)
        : row.hasEVCharging !== undefined
          ? Boolean(row.hasEVCharging)
          : hasAmenityMatch(amenitiesList, ["ev", "charging", "charger"]),
    hasValet:
      row.has_valet !== undefined
        ? Boolean(row.has_valet)
        : row.hasValet !== undefined
          ? Boolean(row.hasValet)
          : hasAmenityMatch(amenitiesList, ["valet"]),
    isAvailable:
      row.is_available !== undefined
        ? Boolean(row.is_available)
        : row.status
          ? row.status !== "inactive"
          : row.isAvailable !== false,
    status: row.status || (row.is_available === false ? "inactive" : "active"),
    rating: Number(row.rating ?? 5.0),
    reviewCount: Number(row.review_count ?? row.reviewCount ?? 0),
    image: normalizedImage,
    images: [normalizedImage],
    schedule,
    owner,
    ownerId: resolvedOwnerId,
    hostId: row.host_id ?? resolvedOwnerId,
    userId: row.user_id ?? resolvedOwnerId,
    description: sanitizeText(row.description || "", { maxLength: 500, allowNewlines: true }),
    createdAt: row.created_at ?? row.createdAt ?? null
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeBookingRecord(row, { maskPin = false } = {}) {
  if (!row) return null;
  const startTime = row.start_time ?? row.startTime ?? "10:00";
  const durationHours = Number(row.duration_hours ?? row.durationHours ?? 1);
  const rentalPlan =
    row.rental_plan ?? row.rentalPlan ?? row.rental_mode ?? row.rentalMode ?? row.category ?? "hourly";
  const endTime = computeEndTimeFromStartAndDuration(
    startTime,
    durationHours,
    row.end_time ?? row.endTime,
    rentalPlan
  );
  const totalAmount = Number(row.total_amount ?? row.totalAmount ?? 50);
  const listingTitle = sanitizeText(
    row.spot_title ??
    row.spotTitle ??
    row.spot_name ??
    row.spotName ??
    row.listing_title ??
    row.listingTitle ??
    "Parking Space",
    { maxLength: 140 }
  );
  const address = sanitizeText(row.spot_address ?? row.spotAddress ?? row.address ?? "", { maxLength: 240 });
  const paymentMethod = row.payment_method ?? row.paymentMethod ?? "pay_at_location";
  const derivedPaymentStatus =
    row.payment_status ??
    row.paymentStatus ??
    (paymentMethod === "upi" ? "pending_verification" : "pending_at_gate");
  const rawPin = row.gate_pin ?? row.gatePin ?? row.pin_code ?? row.pinCode ?? null;
  const resolvedGatePin = maskPin || !rawPin ? null : String(rawPin);
  const resolvedPlate = sanitizeVehiclePlate(
    row.license_plate ?? row.licensePlate ?? row.vehicle_number ?? row.vehicleNumber ?? ""
  );
  const resolvedSpotId = row.spot_id ?? row.spotId ?? row.listing_id ?? row.listingId;

  return {
    id: row.id,
    userId: row.user_id ?? row.userId ?? null,
    userEmail: row.user_email ?? row.userEmail ?? "",
    userName: row.user_name ?? row.userName ?? "Customer",
    listingId: resolvedSpotId,
    spotId: resolvedSpotId,
    listingTitle,
    spotTitle: listingTitle,
    spotName: listingTitle,
    category: row.category || rentalPlan || "hourly",
    rentalMode: rentalPlan,
    rentalPlan,
    address,
    spotAddress: address,
    date: row.booking_date ?? row.bookingDate ?? row.date ?? "",
    bookingDate: row.booking_date ?? row.bookingDate ?? row.date ?? "",
    startTime,
    endTime,
    durationHours,
    hourlyRate: Number(row.hourly_rate ?? row.hourlyRate ?? Math.round(totalAmount / Math.max(1, durationHours))),
    rentalAmount: Number(row.rental_amount ?? row.rentalAmount ?? totalAmount),
    platformFee: Number(row.platform_fee ?? row.platformFee ?? 0),
    gstAmount: Number(row.gst_amount ?? row.gstAmount ?? 0),
    totalAmount,
    ownerEarnings: Number(row.owner_earnings ?? row.ownerEarnings ?? Math.round(totalAmount * 0.88)),
    status: row.status || "confirmed",
    paymentMethod,
    paymentStatus: derivedPaymentStatus,
    transactionId: row.transaction_id ?? row.transactionId ?? null,
    vehicleType: row.vehicle_type ?? row.vehicleType ?? "four_wheeler",
    vehicleNumber: resolvedPlate,
    licensePlate: resolvedPlate,
    ownerName: row.owner_name ?? row.ownerName ?? "Verified Host",
    ownerPhone: row.owner_phone ?? row.ownerPhone ?? "",
    pinCode: resolvedGatePin,
    gatePin: resolvedGatePin,
    qrCode:
      row.qr_code ??
      row.qrCode ??
      `PKT-${String(row.id || "VERIFIED").slice(0, 8).toUpperCase()}-VERIFIED`,
    checkedInAt: row.checked_in_at ?? row.checkedInAt ?? null,
    bookingCreatedAt: row.created_at ?? row.bookingCreatedAt ?? null
  };
}

function normalizeMessageRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    listingId: row.listing_id ?? row.listingId,
    senderId: row.sender_id ?? row.senderId ?? null,
    sender: row.sender === "owner" ? "owner" : "customer",
    senderName: sanitizeText(row.sender_name ?? row.senderName ?? "User", { maxLength: 80 }),
    text: sanitizeText(row.text || "", { maxLength: 500, allowNewlines: true }),
    timestamp: row.timestamp || "",
    date: row.message_date ?? row.date ?? "Today"
  };
}

async function requireActiveSupabaseUser() {
  if (!isSupabaseConfigured) {
    throw new Error("Live cloud database is not configured.");
  }
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.user) {
    throw new Error("Authentication required: Please log in with an active session.");
  }
  return session.user;
}

async function verifyListingOwnershipOrAdmin(listingId, authUserId) {
  const { data: row, error } = await supabase
    .from("listings")
    .select("*")
    .eq("id", listingId)
    .maybeSingle();

  if (error || !row) {
    throw new Error("Parking space not found.");
  }

  const rowOwnerId = row.host_id ?? row.user_id ?? row.owner_id ?? null;
  if (rowOwnerId === authUserId || row.host_id === authUserId || row.user_id === authUserId) {
    return row;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authUserId)
    .maybeSingle();

  if (profile?.role === "admin") return row;

  throw new Error("Access denied: You can only modify or delete your own parking listings.");
}

export const supabaseDataService = {
  /**
   * Fetch all parking space listings (used for owner dashboard inventory)
   */
  async fetchListings() {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from("listings")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        return null;
      }
      return Array.isArray(data) ? data.map(normalizeListingRecord).filter(Boolean) : null;
    } catch {
      return null;
    }
  },

  /**
   * Nationwide bounding-box + exact Haversine query around selectedLocation
   */
  async fetchListingsByBounds({ lat, lng, radiusKm = 5 } = {}) {
    if (!isSupabaseConfigured) return null;
    const numLat = parseFloat(lat);
    const numLng = parseFloat(lng);
    if (!isValidCoordinate(numLat, numLng)) return [];

    const safeRadiusKm = clampNumber(radiusKm, 1, 50, 5);
    const latDelta = safeRadiusKm / 111.32;
    const cosLat = Math.max(0.2, Math.cos((numLat * Math.PI) / 180));
    const lngDelta = safeRadiusKm / (111.32 * cosLat);

    try {
      const { data, error } = await supabase
        .from("listings")
        .select("*")
        .gte("lat", numLat - latDelta)
        .lte("lat", numLat + latDelta)
        .gte("lng", numLng - lngDelta)
        .lte("lng", numLng + lngDelta)
        .order("created_at", { ascending: false });

      if (error || !Array.isArray(data)) {
        return [];
      }

      return data
        .map(normalizeListingRecord)
        .filter(Boolean)
        .map((spot) => {
          const distanceKm = calculateHaversineDistanceKm(numLat, numLng, spot.lat, spot.lng);
          return {
            ...spot,
            distanceKm,
            distanceMeters: Math.round(distanceKm * 1000)
          };
        })
        .filter((spot) => Number.isFinite(spot.distanceKm) && spot.distanceKm <= safeRadiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm);
    } catch {
      return [];
    }
  },

  /**
   * Create new parking space listing (authenticated owner ID verified from JWT session)
   */
  async createListing(listingData, userProfile) {
    if (!isSupabaseConfigured) return null;
    try {
      const authUser = await requireActiveSupabaseUser();

      const parsedLat = parseFloat(listingData.latitude ?? listingData.lat);
      const parsedLng = parseFloat(listingData.longitude ?? listingData.lng);
      if (!isValidCoordinate(parsedLat, parsedLng)) {
        throw new Error("Invalid coordinates supplied.");
      }

      const cleanLat = Number(parsedLat.toFixed(6));
      const cleanLng = Number(parsedLng.toFixed(6));
      const spatialCell = listingData.spatialCell || getGlobalSpatialIndex(cleanLat, cleanLng);

      const cleanTitle = sanitizeText(listingData.title, { maxLength: 100 });
      const cleanLocality = sanitizeText(listingData.locality, { maxLength: 120 });
      const cleanAddress = sanitizeText(listingData.address, { maxLength: 200 });
      if (!cleanTitle || !cleanLocality || !cleanAddress) {
        throw new Error("Title, locality, and address are required.");
      }

      const ownerName = sanitizeText(
        userProfile?.name || authUser.user_metadata?.full_name || "Verified Host",
        { maxLength: 80 }
      );
      // Never write raw unmasked host phone PII into publicly readable listings metadata
      const ownerPhone = maskPhoneNumber(userProfile?.phone);

      const cleanCategory = sanitizeText(listingData.category || "commercial", { maxLength: 32 });
      const amenities = buildListingAmenities(listingData);
      const features = buildListingFeatures({
        schedule: listingData.schedule || {},
        ownerName,
        ownerPhone,
        spatialCell,
        existingFeatures: listingData.features || []
      });

      // Match exact public.listings SQL schema (omits id so Postgres generates UUID)
      const payload = {
        host_id: authUser.id,
        user_id: authUser.id,
        title: cleanTitle,
        category: cleanCategory,
        parking_type: sanitizeText(listingData.parkingType || cleanCategory, { maxLength: 48 }),
        city: extractCityFromLocality(cleanLocality, listingData.city),
        locality: cleanLocality,
        address: cleanAddress,
        lat: cleanLat,
        lng: cleanLng,
        hourly_rate: clampNumber(listingData.hourlyPrice ?? listingData.hourlyRate, 20, 50000, 50),
        daily_rate:
          listingData.dailyPrice || listingData.dailyRate
            ? clampNumber(listingData.dailyPrice ?? listingData.dailyRate, 150, 500000, 400)
            : null,
        monthly_rate:
          listingData.monthlyPrice || listingData.monthlyRate
            ? clampNumber(listingData.monthlyPrice ?? listingData.monthlyRate, 1000, 5000000, 5000)
            : null,
        vehicle_types: Array.isArray(listingData.vehicleTypes)
          ? listingData.vehicleTypes
          : ["four_wheeler", "suv"],
        amenities,
        features,
        description: sanitizeText(listingData.description || "", { maxLength: 500, allowNewlines: true }),
        image_url: sanitizeImageUrl(listingData.imageUrl || listingData.image),
        is_available: true,
        status: "active"
      };

      const { data, error } = await safeInsert("listings", payload);

      if (error) {
        throw new Error(error.message || "Failed to create space listing.");
      }
      return normalizeListingRecord(data);
    } catch (err) {
      throw err;
    }
  },

  /**
   * Update existing parking space listing (ownership & session verified)
   */
  async updateListing(id, updatedFields) {
    if (!isSupabaseConfigured) return null;
    try {
      const authUser = await requireActiveSupabaseUser();
      const existingRow = await verifyListingOwnershipOrAdmin(id, authUser.id);
      const existingMeta = parseListingMetadata(existingRow, existingRow.lat, existingRow.lng);

      const formatted = {};
      if (updatedFields.hourlyPrice !== undefined || updatedFields.hourlyRate !== undefined) {
        formatted.hourly_rate = clampNumber(
          updatedFields.hourlyPrice ?? updatedFields.hourlyRate,
          20,
          50000,
          50
        );
      }
      if (updatedFields.dailyPrice !== undefined || updatedFields.dailyRate !== undefined) {
        formatted.daily_rate = clampNumber(
          updatedFields.dailyPrice ?? updatedFields.dailyRate,
          150,
          500000,
          400
        );
      }
      if (updatedFields.monthlyPrice !== undefined || updatedFields.monthlyRate !== undefined) {
        formatted.monthly_rate = clampNumber(
          updatedFields.monthlyPrice ?? updatedFields.monthlyRate,
          1000,
          5000000,
          5000
        );
      }
      if (updatedFields.isAvailable !== undefined) {
        formatted.is_available = Boolean(updatedFields.isAvailable);
        formatted.status = updatedFields.isAvailable ? "active" : "inactive";
      }
      if (updatedFields.schedule !== undefined || updatedFields.features !== undefined) {
        formatted.features = buildListingFeatures({
          schedule: updatedFields.schedule || existingMeta.schedule,
          ownerName: existingMeta.owner?.name,
          ownerPhone: existingMeta.owner?.phone,
          spatialCell: updatedFields.schedule?.spatialCell || existingMeta.schedule?.spatialCell,
          existingFeatures: updatedFields.features || existingRow.features || []
        });
      }
      if (updatedFields.amenities !== undefined) {
        formatted.amenities = buildListingAmenities({ amenities: updatedFields.amenities });
      }
      if (updatedFields.description !== undefined) {
        formatted.description = sanitizeText(updatedFields.description, { maxLength: 500, allowNewlines: true });
      }

      const { data, error } = await supabase
        .from("listings")
        .update(formatted)
        .eq("id", id)
        .select()
        .single();

      if (error) throw new Error(error.message);
      return normalizeListingRecord(data);
    } catch (err) {
      throw err;
    }
  },

  /**
   * Delete parking space listing (relies on Supabase RLS auth.uid() = coalesce(host_id, user_id) or admin)
   */
  async deleteListing(id) {
    if (!isSupabaseConfigured) return;
    await requireActiveSupabaseUser();

    const { data, error } = await supabase
      .from("listings")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      throw new Error(error.message || "Failed to delete parking space.");
    }

    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(
        "Unable to delete parking space. Ensure you own this listing and try again."
      );
    }

    return data[0];
  },

  /**
   * Fetch bookings belonging to the authenticated user (driver reservations + incoming host bookings with PIN omitted)
   */
  async fetchBookings(userIdOverride = null) {
    if (!isSupabaseConfigured) return null;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const targetUserId = userIdOverride || session?.user?.id;
      if (!targetUserId) return null;

      const [driverRes, hostRpcRes] = await Promise.all([
        supabase
          .from("bookings")
          .select("*")
          .eq("user_id", targetUserId)
          .order("created_at", { ascending: false }),
        supabase.rpc("get_host_bookings")
      ]);

      let hostRows = [];
      if (!hostRpcRes.error && Array.isArray(hostRpcRes.data)) {
        hostRows = hostRpcRes.data;
      } else if (
        hostRpcRes.error &&
        (hostRpcRes.error.code === "PGRST202" ||
          hostRpcRes.error.code === "42883" ||
          /Could not find the function/i.test(hostRpcRes.error.message || ""))
      ) {
        const { data: ownListings } = await supabase
          .from("listings")
          .select("id")
          .or(`host_id.eq.${targetUserId},user_id.eq.${targetUserId}`);

        const ownListingIds = (Array.isArray(ownListings) ? ownListings : []).map((l) => String(l.id));
        if (ownListingIds.length > 0) {
          const legacyHostRes = await supabase
            .from("bookings")
            .select(
              "id, user_id, listing_id, spot_id, spot_name, spot_title, spot_address, rental_mode, rental_plan, booking_date, start_time, end_time, duration_hours, total_amount, status, payment_method, payment_status, transaction_id, vehicle_type, vehicle_number, license_plate, checked_in_at, created_at"
            )
            .in("listing_id", ownListingIds)
            .order("created_at", { ascending: false });

          if (!legacyHostRes.error && Array.isArray(legacyHostRes.data)) {
            hostRows = legacyHostRes.data;
          }
        }
      }

      if (driverRes.error && hostRows.length === 0) {
        return null;
      }

      const mergedMap = new Map();
      if (Array.isArray(driverRes.data)) {
        driverRes.data.forEach((row) => {
          const norm = normalizeBookingRecord(row, { maskPin: false });
          if (norm?.id) mergedMap.set(norm.id, norm);
        });
      }
      hostRows.forEach((row) => {
        const existing = mergedMap.get(row.id);
        if (!existing) {
          const norm = normalizeBookingRecord(row, { maskPin: row.user_id !== targetUserId });
          if (norm?.id) mergedMap.set(norm.id, norm);
        }
      });

      return Array.from(mergedMap.values()).sort((a, b) =>
        String(b.bookingCreatedAt || "").localeCompare(String(a.bookingCreatedAt || ""))
      );
    } catch {
      return null;
    }
  },

  /**
   * Transactional atomic booking creation with active session verification.
   * Uses standard public.bookings columns (spot_id, spot_title, rental_plan, end_time, license_plate, gate_pin)
   * with safe schema fallback when connecting against legacy table schemas.
   */
  async createBookingAtomic(bookingData, fallbackListing = null) {
    if (!isSupabaseConfigured) return null;
    const authUser = await requireActiveSupabaseUser();
    const userId = authUser.id || bookingData.userId;

    const cleanPlate = sanitizeVehiclePlate(bookingData.vehicleNumber || bookingData.licensePlate || "");
    const durationHours = clampNumber(bookingData.durationHours, 0.5, 720, 1);
    const spotId = sanitizeText(String(bookingData.listingId || bookingData.spotId || ""), { maxLength: 96 });
    const bookingDate = sanitizeText(bookingData.date || bookingData.bookingDate, { maxLength: 16 });
    const startTime = sanitizeText(bookingData.startTime || "10:00", { maxLength: 8 });
    const rentalPlan = sanitizeText(
      bookingData.rentalPlan || bookingData.rentalMode || bookingData.category || "hourly",
      { maxLength: 32 }
    );
    const endTime = computeEndTimeFromStartAndDuration(
      startTime,
      durationHours,
      bookingData.endTime,
      rentalPlan
    );
    const vehicleType = sanitizeText(bookingData.vehicleType || "four_wheeler", { maxLength: 32 });

    const paymentMethod = ["upi", "pay_at_location"].includes(bookingData.paymentMethod)
      ? bookingData.paymentMethod
      : "pay_at_location";
    // Payment status remains pending until server-side webhook/attendant confirmation
    const paymentStatus =
      paymentMethod === "upi" ? "pending_verification" : "pending_at_gate";
    const transactionId = bookingData.transactionId
      ? sanitizeText(bookingData.transactionId, { maxLength: 64 })
      : null;

    const hourlyRate = clampNumber(bookingData.hourlyRate, 20, 50000, 50);
    const rentalAmount = clampNumber(bookingData.rentalAmount, 20, 5000000, hourlyRate);
    const platformFee = clampNumber(bookingData.platformFee, 0, 1000000, 0);
    const gstAmount = clampNumber(bookingData.gstAmount, 0, 500000, 0);
    const totalAmount = clampNumber(
      bookingData.totalAmount,
      20,
      5000000,
      rentalAmount + platformFee + gstAmount
    );
    const ownerEarnings = clampNumber(
      bookingData.ownerEarnings,
      0,
      5000000,
      Math.round(totalAmount * 0.88)
    );
    const gatePin = sanitizeText(
      String(bookingData.gatePin || bookingData.pinCode || generateSecureGatePin()),
      { maxLength: 8 }
    );

    const spotTitle = sanitizeText(
      bookingData.listingTitle || bookingData.spotTitle || bookingData.spotName || fallbackListing?.title || "Parking Bay",
      { maxLength: 140 }
    );
    const spotAddress = sanitizeText(
      bookingData.address || bookingData.spotAddress || fallbackListing?.address || "India",
      { maxLength: 240 }
    );

    // 1. Prefer server-side PostgreSQL atomic RPC (overlap lock + server pricing + CSPRNG PIN)
    let data = null;
    let error = null;
    const rpcRes = await supabase.rpc("create_atomic_booking", {
      p_spot_id: spotId,
      p_spot_title: spotTitle,
      p_spot_address: spotAddress,
      p_rental_plan: rentalPlan,
      p_booking_date: bookingDate,
      p_start_time: startTime,
      p_end_time: endTime,
      p_duration_hours: durationHours,
      p_vehicle_type: vehicleType,
      p_license_plate: cleanPlate,
      p_payment_method: paymentMethod,
      p_fallback_hourly_rate: hourlyRate
    });

    if (!rpcRes.error && rpcRes.data) {
      data = rpcRes.data;
    } else if (
      rpcRes.error &&
      rpcRes.error.code !== "PGRST202" &&
      rpcRes.error.code !== "42883" &&
      !/Could not find the function/i.test(rpcRes.error.message || "")
    ) {
      throw new Error(rpcRes.error.message || "Failed to confirm parking reservation.");
    } else {
      // 2. Fallback when hardening RPC has not yet been applied in Supabase
      let { data: existingSlots, error: overlapError } = await supabase
        .from("bookings")
        .select("*")
        .eq("spot_id", spotId)
        .eq("booking_date", bookingDate)
        .neq("status", "cancelled");

      if (overlapError && (overlapError.code === "PGRST204" || overlapError.code === "42703" || /column/i.test(overlapError.message || ""))) {
        const legacyOverlapRes = await supabase
          .from("bookings")
          .select("id, start_time, duration_hours, rental_mode, status")
          .eq("listing_id", spotId)
          .eq("booking_date", bookingDate)
          .neq("status", "cancelled");
        existingSlots = legacyOverlapRes.data;
      }

      if (Array.isArray(existingSlots) && existingSlots.length > 0) {
        const hasOverlap = existingSlots.some((slot) => {
          const slotStart = slot.start_time || "00:00";
          const slotEnd = computeEndTimeFromStartAndDuration(
            slotStart,
            slot.duration_hours || 1,
            slot.end_time,
            slot.rental_plan || slot.rental_mode || "hourly"
          );
          return startTime < slotEnd && endTime > slotStart;
        });
        if (hasOverlap) {
          throw new Error(
            "Double-booking prevented: This slot is already booked for this time window. Please pick another time slot."
          );
        }
      }

      const insertPayload = {
        user_id: userId,
        spot_id: spotId,
        spot_title: spotTitle,
        spot_address: spotAddress,
        rental_plan: rentalPlan,
        booking_date: bookingDate,
        start_time: startTime,
        end_time: endTime,
        vehicle_type: vehicleType,
        license_plate: cleanPlate,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        total_amount: totalAmount,
        gate_pin: gatePin,
        status: "confirmed"
      };

      const insertRes = await safeInsert("bookings", insertPayload);
      data = insertRes.data;
      error = insertRes.error;
    }

    if (error) {
      throw new Error(error.message || "Failed to confirm parking reservation.");
    }

    const normalized = normalizeBookingRecord(data);
    return normalized
      ? {
        ...normalized,
        userEmail: (authUser.email || bookingData.userEmail || "").toLowerCase(),
        userName: sanitizeText(
          authUser.user_metadata?.full_name || bookingData.userName || "Customer",
          { maxLength: 80 }
        ),
        endTime,
        hourlyRate,
        rentalAmount,
        platformFee,
        gstAmount,
        ownerEarnings,
        ownerName: sanitizeText(
          bookingData.ownerName || fallbackListing?.owner?.name || "Verified Host",
          { maxLength: 80 }
        ),
        ownerPhone: sanitizeText(
          bookingData.ownerPhone || fallbackListing?.owner?.maskedPhone || "",
          { maxLength: 24 }
        ),
        paymentMethod: bookingData.paymentMethod || normalized.paymentMethod,
        paymentStatus: paymentStatus || normalized.paymentStatus,
        transactionId: transactionId || normalized.transactionId,
        pinCode: normalized.gatePin || normalized.pinCode || gatePin,
        gatePin: normalized.gatePin || normalized.pinCode || gatePin
      }
      : null;
  },

  /**
   * Cancel an existing booking (session required)
   */
  async cancelBooking(id) {
    if (!isSupabaseConfigured) return null;
    const authUser = await requireActiveSupabaseUser();

    const { data, error } = await supabase
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("user_id", authUser.id)
      .neq("status", "checked_in")
      .select()
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) {
      throw new Error("Booking not found, already checked in, or unauthorized.");
    }
    return normalizeBookingRecord(data);
  },

  /**
   * Host Gate PIN / OTP verification (uses SECURITY DEFINER verify_booking_pin RPC first so raw PINs stay server-side)
   */
  async verifyBookingGatePin(bookingId, enteredPin) {
    if (!isSupabaseConfigured) return null;
    await requireActiveSupabaseUser();

    const cleanPin = sanitizeText(String(enteredPin || ""), { maxLength: 8 }).trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      throw new Error("Invalid Gate PIN");
    }

    if (UUID_REGEX.test(String(bookingId || ""))) {
      const rpcRes = await supabase.rpc("verify_booking_pin", {
        p_booking_id: bookingId,
        p_pin: cleanPin
      });

      if (!rpcRes.error && rpcRes.data) {
        if (!rpcRes.data.verified) {
          throw new Error(rpcRes.data.message || "Invalid Gate PIN");
        }
        return {
          verified: true,
          booking: normalizeBookingRecord(rpcRes.data.booking, { maskPin: true })
        };
      }

      if (
        rpcRes.error &&
        rpcRes.error.code !== "PGRST202" &&
        rpcRes.error.code !== "42883" &&
        !/Could not find the function/i.test(rpcRes.error.message || "")
      ) {
        throw new Error(rpcRes.error.message || "Unable to verify Gate PIN.");
      }
    }

    // Fallback path when verify_booking_pin RPC has not yet been applied
    const { data: row, error: fetchErr } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", bookingId)
      .maybeSingle();

    if (fetchErr || !row) {
      throw new Error("Booking not found or access denied.");
    }

    const rawRowPin = row.gate_pin ?? row.pin_code ?? null;
    const expectedPin = rawRowPin ? String(rawRowPin).trim() : "";
    if (!expectedPin || cleanPin !== expectedPin) {
      throw new Error("Invalid Gate PIN");
    }

    const nowIso = new Date().toISOString();
    const updateFields = {
      status: "checked_in",
      payment_status: "paid",
      checked_in_at: nowIso
    };

    let { data: updated, error: updateErr } = await supabase
      .from("bookings")
      .update(updateFields)
      .eq("id", bookingId)
      .select()
      .single();

    if (updateErr && (updateErr.code === "PGRST204" || updateErr.code === "42703" || /checked_in_at/i.test(updateErr.message || ""))) {
      const { checked_in_at, ...retryFields } = updateFields;
      const retryRes = await supabase
        .from("bookings")
        .update(retryFields)
        .eq("id", bookingId)
        .select()
        .single();
      updated = retryRes.data;
      updateErr = retryRes.error;
    }

    if (updateErr) {
      throw new Error(updateErr.message || "Unable to complete check-in.");
    }

    return {
      verified: true,
      booking: normalizeBookingRecord(updated, { maskPin: true })
    };
  },

  /**
   * Top Quick Check-In: searches active incoming host bookings matching the 4-digit Gate PIN
   */
  async verifyHostGatePinByCode(enteredPin) {
    if (!isSupabaseConfigured) return null;
    const authUser = await requireActiveSupabaseUser();

    const cleanPin = sanitizeText(String(enteredPin || ""), { maxLength: 8 }).trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      throw new Error("No active booking matches that PIN");
    }

    const rpcRes = await supabase.rpc("verify_host_gate_pin", {
      p_pin: cleanPin
    });

    if (!rpcRes.error && rpcRes.data) {
      if (!rpcRes.data.verified) {
        throw new Error(rpcRes.data.message || "No active booking matches that PIN");
      }
      return {
        verified: true,
        booking: normalizeBookingRecord(rpcRes.data.booking, { maskPin: true })
      };
    }

    if (
      rpcRes.error &&
      rpcRes.error.code !== "PGRST202" &&
      rpcRes.error.code !== "42883" &&
      !/Could not find the function/i.test(rpcRes.error.message || "")
    ) {
      throw new Error(rpcRes.error.message || "Unable to verify Gate PIN.");
    }

    // Fallback when verify_host_gate_pin RPC has not yet been applied
    const { data: hostListings } = await supabase
      .from("listings")
      .select("id")
      .or(`host_id.eq.${authUser.id},user_id.eq.${authUser.id}`);

    const hostListingIds = (Array.isArray(hostListings) ? hostListings : []).map((l) => String(l.id));
    if (hostListingIds.length === 0) {
      throw new Error("No active booking matches that PIN");
    }

    const { data: candidateBookings, error: queryErr } = await supabase
      .from("bookings")
      .select("*")
      .in("listing_id", hostListingIds);

    let candidates = Array.isArray(candidateBookings) ? candidateBookings : [];
    if (queryErr || candidates.length === 0) {
      const spotRes = await supabase
        .from("bookings")
        .select("*")
        .in("spot_id", hostListingIds);
      if (Array.isArray(spotRes.data)) {
        candidates = spotRes.data;
      }
    }

    const match = candidates.find((row) => {
      const normStatus = String(row.status || "").trim().toLowerCase();
      if (normStatus === "checked_in" || normStatus === "cancelled") return false;
      const rawPin = row.gate_pin ?? row.pin_code ?? null;
      const rowPin = rawPin ? String(rawPin).trim() : "";
      return Boolean(rowPin && rowPin === cleanPin);
    });

    if (!match) {
      throw new Error("No active booking matches that PIN");
    }

    return this.verifyBookingGatePin(match.id, cleanPin);
  },

  /**
   * Fetch chat messages for a specific listing (requires active session)
   */
  async fetchMessages(listingId) {
    if (!isSupabaseConfigured || !listingId) return [];
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return [];

      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("listing_id", listingId)
        .order("created_at", { ascending: true });

      if (error) {
        return [];
      }
      return Array.isArray(data) ? data.map(normalizeMessageRecord).filter(Boolean) : [];
    } catch {
      return [];
    }
  },

  /**
   * Send a chat message with JWT-verified sender identity
   */
  async sendChatMessage({ listingId, sender, senderName, text, timestamp }) {
    if (!isSupabaseConfigured) return null;
    const authUser = await requireActiveSupabaseUser();

    const cleanText = sanitizeText(text, { maxLength: 500, allowNewlines: true });
    if (!cleanText) {
      throw new Error("Message cannot be empty.");
    }

    const payload = {
      id: "msg-" + Date.now().toString(36) + "-" + Math.random().toString(36).substring(2, 6),
      listing_id: sanitizeText(listingId, { maxLength: 64 }),
      sender_id: authUser.id,
      sender: sender === "owner" ? "owner" : "customer",
      sender_name: sanitizeText(senderName || authUser.user_metadata?.full_name || "User", { maxLength: 80 }),
      text: cleanText,
      timestamp: sanitizeText(
        timestamp || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        { maxLength: 20 }
      ),
      message_date: "Today"
    };

    const { data, error } = await safeInsert("messages", payload);

    if (error) throw new Error(error.message);
    return normalizeMessageRecord(data);
  }
};

export default supabaseDataService;
