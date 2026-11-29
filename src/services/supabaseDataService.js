/**
 * PARKIT — Supabase PostgreSQL Data Service (100% Free Architecture)
 * Provides direct, persistent access to Listings, Bookings, Messages,
 * and Atomic Slot Concurrency via Supabase PostgREST & Stored Procedures.
 */

import { supabase, isSupabaseConfigured } from "../lib/supabase";
import {
  getGlobalSpatialIndex,
  calculateHaversineDistanceKm
} from "../utils/spatialSearch";
import {
  sanitizeText,
  sanitizeImageUrl,
  sanitizeVehiclePlate,
  isValidCoordinate,
  clampNumber
} from "../utils/security";

function normalizeListingRecord(row) {
  if (!row) return null;
  const lat = isValidCoordinate(row.lat, row.lng) ? parseFloat(row.lat) : 19.0760;
  const lng = isValidCoordinate(row.lat, row.lng) ? parseFloat(row.lng) : 72.8777;
  const schedule = row.schedule || {};

  return {
    id: row.id,
    title: sanitizeText(row.title || "", { maxLength: 100 }),
    category: row.category || "commercial",
    locality: sanitizeText(row.locality || "India", { maxLength: 120 }),
    address: sanitizeText(row.address || "", { maxLength: 200 }),
    lat,
    lng,
    latitude: lat,
    longitude: lng,
    spatialCell: schedule.spatialCell || getGlobalSpatialIndex(lat, lng),
    hourlyPrice: Number(row.hourly_price ?? row.hourlyPrice ?? 50),
    dailyPrice: row.daily_price !== undefined ? Number(row.daily_price) : row.dailyPrice,
    monthlyPrice: row.monthly_price !== undefined ? Number(row.monthly_price) : row.monthlyPrice,
    vehicleTypes: Array.isArray(row.vehicle_types)
      ? row.vehicle_types
      : Array.isArray(row.vehicleTypes)
      ? row.vehicleTypes
      : ["four_wheeler", "suv"],
    isCovered: Boolean(row.is_covered ?? row.isCovered),
    hasCCTV: Boolean(row.has_cctv ?? row.hasCCTV),
    hasSecurity: Boolean(row.has_security ?? row.hasSecurity),
    hasEVCharging: Boolean(row.has_ev_charging ?? row.hasEVCharging),
    hasValet: Boolean(row.has_valet ?? row.hasValet),
    isAvailable: row.is_available !== undefined ? Boolean(row.is_available) : (row.isAvailable !== false),
    rating: Number(row.rating ?? 5.0),
    reviewCount: Number(row.review_count ?? row.reviewCount ?? 0),
    image: sanitizeImageUrl(row.image),
    images: [sanitizeImageUrl(row.image)],
    schedule,
    owner: row.owner || { name: "Verified Host", phone: "+91 98200 •••••", verified: true },
    ownerId: row.owner_id ?? row.ownerId ?? null,
    description: sanitizeText(row.description || "", { maxLength: 500, allowNewlines: true }),
    createdAt: row.created_at ?? row.createdAt ?? null
  };
}

function normalizeBookingRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id ?? row.userId ?? null,
    userEmail: row.user_email ?? row.userEmail ?? "",
    userName: row.user_name ?? row.userName ?? "Customer",
    listingId: row.listing_id ?? row.listingId,
    listingTitle: sanitizeText(row.listing_title ?? row.listingTitle ?? "", { maxLength: 100 }),
    category: row.category || "commercial",
    address: sanitizeText(row.address || "", { maxLength: 200 }),
    date: row.date,
    startTime: row.start_time ?? row.startTime,
    endTime: row.end_time ?? row.endTime,
    durationHours: Number(row.duration_hours ?? row.durationHours ?? 1),
    hourlyRate: Number(row.hourly_rate ?? row.hourlyRate ?? 50),
    rentalAmount: Number(row.rental_amount ?? row.rentalAmount ?? 50),
    platformFee: Number(row.platform_fee ?? row.platformFee ?? 0),
    gstAmount: Number(row.gst_amount ?? row.gstAmount ?? 0),
    totalAmount: Number(row.total_amount ?? row.totalAmount ?? 50),
    ownerEarnings: Number(row.owner_earnings ?? row.ownerEarnings ?? 0),
    status: row.status || "confirmed",
    paymentMethod: row.payment_method ?? row.paymentMethod ?? "pay_at_location",
    paymentStatus: row.payment_status ?? row.paymentStatus ?? "pending_at_gate",
    transactionId: row.transaction_id ?? row.transactionId ?? null,
    vehicleType: row.vehicle_type ?? row.vehicleType ?? "four_wheeler",
    vehicleNumber: row.vehicle_number ?? row.vehicleNumber ?? "",
    ownerName: row.owner_name ?? row.ownerName ?? "Verified Host",
    ownerPhone: row.owner_phone ?? row.ownerPhone ?? "",
    pinCode: row.pin_code ?? row.pinCode ?? "",
    qrCode: row.qr_code ?? row.qrCode ?? "",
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
    .select("owner_id")
    .eq("id", listingId)
    .maybeSingle();

  if (error || !row) {
    throw new Error("Parking space not found.");
  }

  if (row.owner_id === authUserId) return true;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authUserId)
    .maybeSingle();

  if (profile?.role === "admin") return true;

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

      const scheduleWithSpatial = {
        ...(listingData.schedule || {}),
        spatialCell
      };

      const ownerName = sanitizeText(
        userProfile?.name || authUser.user_metadata?.full_name || "Verified Host",
        { maxLength: 80 }
      );
      const ownerPhone = userProfile?.phone || "+91 98200 •••••";

      const payload = {
        id: listingData.id || "pkt-" + Date.now().toString(36),
        title: cleanTitle,
        category: sanitizeText(listingData.category || "commercial", { maxLength: 32 }),
        locality: cleanLocality,
        address: cleanAddress,
        lat: cleanLat,
        lng: cleanLng,
        hourly_price: clampNumber(listingData.hourlyPrice, 20, 5000, 50),
        daily_price: listingData.dailyPrice ? clampNumber(listingData.dailyPrice, 150, 25000, 400) : null,
        monthly_price: listingData.monthlyPrice ? clampNumber(listingData.monthlyPrice, 1000, 250000, 5000) : null,
        vehicle_types: Array.isArray(listingData.vehicleTypes) ? listingData.vehicleTypes : ["four_wheeler", "suv"],
        is_covered: Boolean(listingData.isCovered),
        has_cctv: Boolean(listingData.hasCCTV),
        has_security: Boolean(listingData.hasSecurity),
        has_ev_charging: Boolean(listingData.hasEVCharging),
        has_valet: Boolean(listingData.hasValet),
        is_available: true,
        rating: 5.0,
        review_count: 0,
        image: sanitizeImageUrl(listingData.image),
        schedule: scheduleWithSpatial,
        owner: {
          id: authUser.id,
          name: ownerName,
          type: "Verified Owner",
          phone: ownerPhone,
          maskedPhone: ownerPhone ? `${ownerPhone.slice(0, 8)}•••••` : "+91 98200 •••••",
          verified: true,
          responseRate: "100%",
          responseTime: "< 5 mins"
        },
        owner_id: authUser.id,
        description: sanitizeText(listingData.description || "", { maxLength: 500, allowNewlines: true })
      };

      const { data, error } = await supabase
        .from("listings")
        .insert(payload)
        .select()
        .single();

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
      await verifyListingOwnershipOrAdmin(id, authUser.id);

      const formatted = {};
      if (updatedFields.hourlyPrice !== undefined) {
        formatted.hourly_price = clampNumber(updatedFields.hourlyPrice, 20, 5000, 50);
      }
      if (updatedFields.dailyPrice !== undefined) {
        formatted.daily_price = clampNumber(updatedFields.dailyPrice, 150, 25000, 400);
      }
      if (updatedFields.monthlyPrice !== undefined) {
        formatted.monthly_price = clampNumber(updatedFields.monthlyPrice, 1000, 250000, 5000);
      }
      if (updatedFields.isAvailable !== undefined) {
        formatted.is_available = Boolean(updatedFields.isAvailable);
      }
      if (updatedFields.schedule !== undefined) {
        formatted.schedule = updatedFields.schedule;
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
   * Delete parking space listing (ownership & session verified)
   */
  async deleteListing(id) {
    if (!isSupabaseConfigured) return;
    const authUser = await requireActiveSupabaseUser();
    await verifyListingOwnershipOrAdmin(id, authUser.id);

    const { error } = await supabase
      .from("listings")
      .delete()
      .eq("id", id);

    if (error) throw new Error(error.message);
  },

  /**
   * Fetch bookings viewable by authenticated user
   */
  async fetchBookings() {
    if (!isSupabaseConfigured) return null;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return null;

      const { data, error } = await supabase
        .from("bookings")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        return null;
      }
      return Array.isArray(data) ? data.map(normalizeBookingRecord).filter(Boolean) : null;
    } catch {
      return null;
    }
  },

  /**
   * Transactional atomic booking creation with active session verification
   * Supports UPI, Debit/Credit Card ('paid') and Pay at Location ('pending_at_gate'),
   * plus graceful fallback when live DB columns/RPC signature lag behind schema.sql.
   */
  async createBookingAtomic(bookingData, fallbackListing = null) {
    if (!isSupabaseConfigured) return null;
    const authUser = await requireActiveSupabaseUser();

    const cleanPlate = sanitizeVehiclePlate(bookingData.vehicleNumber || "");
    const durationHours = clampNumber(bookingData.durationHours, 0.5, 720, 1);
    const listingId = sanitizeText(bookingData.listingId, { maxLength: 64 });
    const bookingDate = sanitizeText(bookingData.date, { maxLength: 16 });
    const startTime = sanitizeText(bookingData.startTime, { maxLength: 8 });
    const endTime = sanitizeText(bookingData.endTime, { maxLength: 8 });
    const vehicleType = sanitizeText(bookingData.vehicleType || "four_wheeler", { maxLength: 32 });

    const paymentMethod = ["upi", "card", "pay_at_location"].includes(bookingData.paymentMethod)
      ? bookingData.paymentMethod
      : "pay_at_location";
    const paymentStatus =
      bookingData.paymentStatus === "paid" && (paymentMethod === "upi" || paymentMethod === "card")
        ? "paid"
        : "pending_at_gate";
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
    const ownerEarnings = clampNumber(bookingData.ownerEarnings, 0, 5000000, 0);

    const ensureListingRowIfMissing = async () => {
      if (!fallbackListing?.id) return false;
      const lat = isValidCoordinate(fallbackListing.lat, fallbackListing.lng)
        ? parseFloat(fallbackListing.lat)
        : 19.0760;
      const lng = isValidCoordinate(fallbackListing.lat, fallbackListing.lng)
        ? parseFloat(fallbackListing.lng)
        : 72.8777;
      const spatialCell = fallbackListing.spatialCell || getGlobalSpatialIndex(lat, lng);

      const { error: insertListingErr } = await supabase.from("listings").insert({
        id: listingId,
        title: sanitizeText(fallbackListing.title || bookingData.listingTitle || "Parking Bay", { maxLength: 100 }),
        category: sanitizeText(fallbackListing.category || bookingData.category || "commercial", { maxLength: 32 }),
        locality: sanitizeText(fallbackListing.locality || "India", { maxLength: 120 }),
        address: sanitizeText(fallbackListing.address || bookingData.address || "India", { maxLength: 200 }),
        lat,
        lng,
        hourly_price: hourlyRate,
        daily_price: fallbackListing.dailyPrice ? Number(fallbackListing.dailyPrice) : null,
        monthly_price: fallbackListing.monthlyPrice ? Number(fallbackListing.monthlyPrice) : null,
        vehicle_types: Array.isArray(fallbackListing.vehicleTypes)
          ? fallbackListing.vehicleTypes
          : ["four_wheeler", "suv"],
        is_covered: Boolean(fallbackListing.isCovered),
        has_cctv: Boolean(fallbackListing.hasCCTV),
        has_security: Boolean(fallbackListing.hasSecurity),
        has_ev_charging: Boolean(fallbackListing.hasEVCharging),
        has_valet: Boolean(fallbackListing.hasValet),
        is_available: true,
        image: sanitizeImageUrl(fallbackListing.image),
        schedule: { ...(fallbackListing.schedule || {}), spatialCell },
        owner: fallbackListing.owner || { name: "Verified Host", phone: "+91 98200 •••••", verified: true },
        owner_id: null,
        description: sanitizeText(fallbackListing.description || "", { maxLength: 500, allowNewlines: true })
      });
      return !insertListingErr || insertListingErr.code === "23505";
    };

    const baseRpcParams = {
      p_listing_id: listingId,
      p_date: bookingDate,
      p_start_time: startTime,
      p_end_time: endTime,
      p_duration_hours: durationHours,
      p_vehicle_type: vehicleType,
      p_vehicle_number: cleanPlate
    };

    const extendedRpcParams = {
      ...baseRpcParams,
      p_payment_method: paymentMethod,
      p_payment_status: paymentStatus,
      p_transaction_id: transactionId,
      p_gst_amount: gstAmount,
      p_hourly_rate: hourlyRate,
      p_rental_amount: rentalAmount,
      p_platform_fee: platformFee,
      p_total_amount: totalAmount,
      p_owner_earnings: ownerEarnings
    };

    const runRpc = async (params) => {
      let result = await supabase.rpc("create_booking_atomic", params);
      if (
        result.error &&
        (result.error.code === "P0002" || result.error.message?.includes("Parking listing not found"))
      ) {
        const seeded = await ensureListingRowIfMissing();
        if (seeded) {
          result = await supabase.rpc("create_booking_atomic", params);
        }
      }
      return result;
    };

    let { data, error } = await runRpc(extendedRpcParams);

    // Fallback to legacy 7-param RPC signature if schema.sql RPC has not been updated on Supabase yet
    if (error && (error.code === "PGRST202" || error.message?.includes("Could not find the function"))) {
      const legacyResult = await runRpc(baseRpcParams);
      data = legacyResult.data;
      error = legacyResult.error;

      if (!error && data?.id) {
        const { data: updatedRow, error: patchErr } = await supabase
          .from("bookings")
          .update({
            gst_amount: gstAmount,
            payment_method: paymentMethod,
            payment_status: paymentStatus,
            transaction_id: transactionId,
            hourly_rate: hourlyRate,
            rental_amount: rentalAmount,
            platform_fee: platformFee,
            total_amount: totalAmount,
            owner_earnings: ownerEarnings
          })
          .eq("id", data.id)
          .select()
          .maybeSingle();

        if (!patchErr && updatedRow) {
          data = updatedRow;
        }
      }
    }

    // Fallback direct RLS-authenticated insert if create_booking_atomic RPC does not exist at all
    if (error && (error.code === "PGRST202" || error.message?.includes("Could not find the function"))) {
      await ensureListingRowIfMissing();

      const { data: overlaps } = await supabase
        .from("bookings")
        .select("id")
        .eq("listing_id", listingId)
        .eq("date", bookingDate)
        .neq("status", "cancelled")
        .lt("start_time", endTime)
        .gt("end_time", startTime)
        .limit(1);

      if (Array.isArray(overlaps) && overlaps.length > 0) {
        throw new Error(
          "Double-booking prevented: This slot is already booked by another driver for this time window. Please pick another time slot."
        );
      }

      const bookingId = "PKT-" + Math.floor(1000 + Math.random() * 9000);
      const pinCode = Math.floor(1000 + Math.random() * 9000).toString().padStart(4, "0");
      const baseInsertPayload = {
        id: bookingId,
        user_id: authUser.id,
        user_email: (authUser.email || bookingData.userEmail || "").toLowerCase(),
        user_name: sanitizeText(
          authUser.user_metadata?.full_name || bookingData.userName || "Customer",
          { maxLength: 80 }
        ),
        listing_id: listingId,
        listing_title: sanitizeText(bookingData.listingTitle || fallbackListing?.title || "Parking Bay", { maxLength: 100 }),
        category: sanitizeText(bookingData.category || fallbackListing?.category || "commercial", { maxLength: 32 }),
        address: sanitizeText(bookingData.address || fallbackListing?.address || "", { maxLength: 200 }),
        date: bookingDate,
        start_time: startTime,
        end_time: endTime,
        duration_hours: durationHours,
        hourly_rate: hourlyRate,
        rental_amount: rentalAmount,
        platform_fee: platformFee,
        total_amount: totalAmount,
        owner_earnings: ownerEarnings,
        status: "confirmed",
        vehicle_type: vehicleType,
        vehicle_number: cleanPlate,
        owner_name: sanitizeText(bookingData.ownerName || fallbackListing?.owner?.name || "Verified Host", { maxLength: 80 }),
        owner_phone: sanitizeText(bookingData.ownerPhone || fallbackListing?.owner?.maskedPhone || "", { maxLength: 24 }),
        pin_code: pinCode,
        qr_code: `${bookingId}-GATE-VERIFIED`
      };

      let insertResult = await supabase
        .from("bookings")
        .insert({
          ...baseInsertPayload,
          gst_amount: gstAmount,
          payment_method: paymentMethod,
          payment_status: paymentStatus,
          transaction_id: transactionId
        })
        .select()
        .single();

      // Retry without extended payment columns if live DB columns are not migrated yet
      if (insertResult.error && insertResult.error.code === "PGRST204") {
        insertResult = await supabase
          .from("bookings")
          .insert(baseInsertPayload)
          .select()
          .single();
      }

      data = insertResult.data;
      error = insertResult.error;
    }

    if (error) {
      if (error.message?.includes("Double-booking conflict") || error.code === "23P01") {
        throw new Error(
          "Double-booking prevented: This slot is already booked by another driver for this time window. Please pick another time slot."
        );
      }
      throw new Error(error.message || "Failed to confirm parking reservation.");
    }

    const normalized = normalizeBookingRecord(data);
    return normalized
      ? {
          ...normalized,
          gstAmount: normalized.gstAmount || gstAmount,
          totalAmount: normalized.totalAmount || totalAmount,
          paymentMethod: bookingData.paymentMethod || normalized.paymentMethod,
          paymentStatus: bookingData.paymentStatus || normalized.paymentStatus,
          transactionId: bookingData.transactionId || normalized.transactionId
        }
      : null;
  },

  /**
   * Cancel an existing booking (session required)
   */
  async cancelBooking(id) {
    if (!isSupabaseConfigured) return null;
    await requireActiveSupabaseUser();

    const { data, error } = await supabase
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return normalizeBookingRecord(data);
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

    const { data, error } = await supabase
      .from("messages")
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return normalizeMessageRecord(data);
  }
};

export default supabaseDataService;
