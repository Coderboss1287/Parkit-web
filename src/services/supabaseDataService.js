/**
 * PARKIT — Supabase PostgreSQL Data Service (100% Free Architecture)
 * Provides direct, persistent access to Listings, Bookings, Messages,
 * and Atomic Slot Concurrency via Supabase PostgREST & Stored Procedures.
 */

import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getGlobalHexSpatialIndex } from "../utils/hexagonalSearch";

function normalizeListingRecord(row) {
  if (!row) return null;
  const lat = Number.isFinite(parseFloat(row.lat)) ? parseFloat(row.lat) : 19.0760;
  const lng = Number.isFinite(parseFloat(row.lng)) ? parseFloat(row.lng) : 72.8777;
  const schedule = row.schedule || {};

  return {
    id: row.id,
    title: row.title,
    category: row.category || "commercial",
    locality: row.locality || "India",
    address: row.address || "",
    lat,
    lng,
    latitude: lat,
    longitude: lng,
    hexCell: schedule.hexCell || getGlobalHexSpatialIndex(lat, lng),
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
    image: row.image || null,
    images: row.image ? [row.image] : (row.images || []),
    schedule,
    owner: row.owner || { name: "Verified Host", phone: "+91 98200 •••••", verified: true },
    ownerId: row.owner_id ?? row.ownerId ?? null,
    description: row.description || "",
    createdAt: row.created_at ?? row.createdAt ?? null
  };
}

export const supabaseDataService = {
  /**
   * Fetch all parking space listings
   */
  async fetchListings() {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from("listings")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.warn("[Supabase] Failed to fetch listings:", error.message);
        return null;
      }
      return Array.isArray(data) ? data.map(normalizeListingRecord) : null;
    } catch (err) {
      console.warn("[Supabase] Exception in fetchListings:", err);
      return null;
    }
  },

  /**
   * Create new parking space listing
   */
  async createListing(listingData, user) {
    if (!isSupabaseConfigured) return null;
    try {
      const parsedLat = parseFloat(listingData.latitude ?? listingData.lat);
      const parsedLng = parseFloat(listingData.longitude ?? listingData.lng);
      const cleanLat = Number.isFinite(parsedLat) ? parsedLat : 19.0760;
      const cleanLng = Number.isFinite(parsedLng) ? parsedLng : 72.8777;
      const hexCell = listingData.hexCell || getGlobalHexSpatialIndex(cleanLat, cleanLng);

      const scheduleWithSpatial = {
        ...(listingData.schedule || {}),
        hexCell
      };

      const payload = {
        id: listingData.id || "pkt-" + Date.now().toString(36),
        title: listingData.title,
        category: listingData.category || "commercial",
        locality: listingData.locality,
        address: listingData.address,
        lat: cleanLat,
        lng: cleanLng,
        hourly_price: Number(listingData.hourlyPrice || 50),
        daily_price: listingData.dailyPrice ? Number(listingData.dailyPrice) : null,
        monthly_price: listingData.monthlyPrice ? Number(listingData.monthlyPrice) : null,
        vehicle_types: listingData.vehicleTypes || ["four_wheeler", "suv"],
        is_covered: Boolean(listingData.isCovered),
        has_cctv: Boolean(listingData.hasCCTV),
        has_security: Boolean(listingData.hasSecurity),
        has_ev_charging: Boolean(listingData.hasEVCharging),
        has_valet: Boolean(listingData.hasValet),
        is_available: true,
        rating: 5.0,
        review_count: 0,
        image: listingData.image || null,
        schedule: scheduleWithSpatial,
        owner: listingData.owner || {
          name: user?.name || "Verified Host",
          phone: user?.phone || "+91 98200 •••••",
          verified: true
        },
        owner_id: user?.id || null,
        description: listingData.description || ""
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
      console.warn("[Supabase] Exception in createListing:", err);
      throw err;
    }
  },

  /**
   * Update existing parking space listing
   */
  async updateListing(id, updatedFields) {
    if (!isSupabaseConfigured) return null;
    try {
      const formatted = {};
      if (updatedFields.hourlyPrice !== undefined) formatted.hourly_price = Number(updatedFields.hourlyPrice);
      if (updatedFields.dailyPrice !== undefined) formatted.daily_price = Number(updatedFields.dailyPrice);
      if (updatedFields.monthlyPrice !== undefined) formatted.monthly_price = Number(updatedFields.monthlyPrice);
      if (updatedFields.isAvailable !== undefined) formatted.is_available = Boolean(updatedFields.isAvailable);
      if (updatedFields.schedule !== undefined) formatted.schedule = updatedFields.schedule;
      if (updatedFields.description !== undefined) formatted.description = updatedFields.description;

      const { data, error } = await supabase
        .from("listings")
        .update(formatted)
        .eq("id", id)
        .select()
        .single();

      if (error) throw new Error(error.message);
      return normalizeListingRecord(data);
    } catch (err) {
      console.warn("[Supabase] Exception in updateListing:", err);
      throw err;
    }
  },

  /**
   * Delete parking space listing
   */
  async deleteListing(id) {
    if (!isSupabaseConfigured) return;
    try {
      const { error } = await supabase
        .from("listings")
        .delete()
        .eq("id", id);

      if (error) throw new Error(error.message);
    } catch (err) {
      console.warn("[Supabase] Exception in deleteListing:", err);
      throw err;
    }
  },

  /**
   * Fetch all bookings viewable by active user
   */
  async fetchBookings() {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase
        .from("bookings")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.warn("[Supabase] Failed to fetch bookings:", error.message);
        return null;
      }
      return data;
    } catch (err) {
      console.warn("[Supabase] Exception in fetchBookings:", err);
      return null;
    }
  },

  /**
   * Transactional atomic booking creation with server-side exclusion locking
   */
  async createBookingAtomic(bookingData) {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase.rpc("create_booking_atomic", {
        p_listing_id: bookingData.listingId,
        p_date: bookingData.date,
        p_start_time: bookingData.startTime,
        p_end_time: bookingData.endTime,
        p_duration_hours: Number(bookingData.durationHours || 1),
        p_vehicle_type: bookingData.vehicleType || "four_wheeler",
        p_vehicle_number: bookingData.vehicleNumber || ""
      });

      if (error) {
        if (error.message?.includes("Double-booking conflict") || error.code === "23P01") {
          throw new Error(
            "Double-booking prevented: This slot is already booked by another driver for this time window. Please pick another time slot."
          );
        }
        throw new Error(error.message || "Failed to confirm parking reservation.");
      }

      return data;
    } catch (err) {
      console.warn("[Supabase] createBookingAtomic error:", err);
      throw err;
    }
  },

  /**
   * Cancel an existing booking
   */
  async cancelBooking(id) {
    if (!isSupabaseConfigured) return;
    try {
      const { data, error } = await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .eq("id", id)
        .select()
        .single();

      if (error) throw new Error(error.message);
      return data;
    } catch (err) {
      console.warn("[Supabase] Exception in cancelBooking:", err);
      throw err;
    }
  },

  /**
   * Fetch chat messages for a specific listing
   */
  async fetchMessages(listingId) {
    if (!isSupabaseConfigured || !listingId) return [];
    try {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("listing_id", listingId)
        .order("created_at", { ascending: true });

      if (error) {
        console.warn("[Supabase] Failed to load messages:", error.message);
        return [];
      }
      return data || [];
    } catch (err) {
      console.warn("[Supabase] Exception in fetchMessages:", err);
      return [];
    }
  },

  /**
   * Send a chat message with verified sender identity
   */
  async sendChatMessage({ listingId, sender, senderName, text, timestamp, userId }) {
    if (!isSupabaseConfigured) return null;
    try {
      const payload = {
        id: "msg-" + Date.now().toString(36) + "-" + Math.random().toString(36).substring(2, 6),
        listing_id: listingId,
        sender_id: userId || null,
        sender: sender === "owner" ? "owner" : "customer",
        sender_name: senderName || "User",
        text,
        timestamp: timestamp || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        message_date: "Today"
      };

      const { data, error } = await supabase
        .from("messages")
        .insert(payload)
        .select()
        .single();

      if (error) throw new Error(error.message);
      return data;
    } catch (err) {
      console.warn("[Supabase] Exception in sendChatMessage:", err);
      throw err;
    }
  }
};

export default supabaseDataService;

