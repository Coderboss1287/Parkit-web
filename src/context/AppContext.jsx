import React, { createContext, useContext, useState, useEffect } from "react";
import { INITIAL_SAMPLE_LISTINGS } from "../data/sampleListings";
import { atlasMaps } from "../services/atlasMapsClient";
import { supabaseDataService } from "../services/supabaseDataService";
import { getGlobalHexSpatialIndex } from "../utils/hexagonalSearch";
import { useAuth } from "./AuthContext";

const AppContext = createContext();

const STORAGE_KEYS = {
  USER: "parkit_user_v1",
  LISTINGS: "parkit_listings_v1",
  BOOKINGS: "parkit_bookings_v1",
  MESSAGES: "parkit_messages_v1",
  ACTIVE_MODE: "parkit_mode_v1"
};

const DEFAULT_BOOKINGS = [];

const DEFAULT_MESSAGES = {};

export function AppProvider({ children }) {
  // Supabase Auth context integration
  const auth = useAuth();

  // Local user state fallback (for offline or initial load)
  const [localUser, setLocalUser] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.USER);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Effective unified user object (prioritizes active Supabase user + PostgreSQL profile)
  const user = auth?.user
    ? {
        id: auth.profile?.id || auth.user.id,
        name: auth.profile?.full_name || auth.user.user_metadata?.full_name || "PARKIT User",
        email: auth.profile?.email || auth.user.email,
        phone: auth.profile?.mobile_number || auth.user.user_metadata?.mobile_number || "",
        role: auth.profile?.role || auth.user.user_metadata?.role || "driver",
        createdAt: auth.profile?.created_at || auth.user.created_at
      }
    : localUser;

  const setUser = (newUser) => {
    setLocalUser(newUser);
  };

  // Current view mode: 'landing' | 'purpose_select' | 'rent_it' | 'give_to_rent'
  const [activeMode, setActiveMode] = useState(() => {
    return "landing";
  });

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState("signup"); // 'signup' | 'login'
  const [authRedirectMode, setAuthRedirectMode] = useState("purpose_select");

  // SVG Wave Page Transition trigger
  const [isTransitioning, setIsTransitioning] = useState(false);

  // Listings state with persistence
  const [listings, setListings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LISTINGS);
      return saved ? JSON.parse(saved) : INITIAL_SAMPLE_LISTINGS;
    } catch {
      return INITIAL_SAMPLE_LISTINGS;
    }
  });

  // Bookings state with persistence
  const [bookings, setBookings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.BOOKINGS);
      return saved ? JSON.parse(saved) : DEFAULT_BOOKINGS;
    } catch {
      return DEFAULT_BOOKINGS;
    }
  });

  // Chat messages with persistence
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.MESSAGES);
      return saved ? JSON.parse(saved) : DEFAULT_MESSAGES;
    } catch {
      return DEFAULT_MESSAGES;
    }
  });

  // Modals
  const [selectedListing, setSelectedListing] = useState(null);
  const [bookingListing, setBookingListing] = useState(null);
  const [chatListing, setChatListing] = useState(null);
  const [callListing, setCallListing] = useState(null);
  const [showMyBookings, setShowMyBookings] = useState(false);
  const [showAddListing, setShowAddListing] = useState(false);
  const [showAIAssistant, setShowAIAssistant] = useState(false);
  // User live geolocation state
  const [userLocation, setUserLocation] = useState(null);

  // Helper to cleanly merge/update dynamically generated nearby listings without duplicates
  const setNearbyDynamicSpots = (spots) => {
    setListings((prev) => {
      const nonDynamic = prev.filter((item) => !item.id.startsWith("pkt-nearby-"));
      return [...spots, ...nonDynamic];
    });
  };

  // Sync with persistent Supabase PostgreSQL (prioritized) or SQLite fallback on mount
  useEffect(() => {
    let isMounted = true;
    async function initDatabaseSync() {
      try {
        let dbListings = null;
        let dbBookings = null;

        if (auth?.isSupabaseConfigured) {
          try {
            const [sbListings, sbBookings] = await Promise.all([
              supabaseDataService.fetchListings(),
              supabaseDataService.fetchBookings()
            ]);
            if (Array.isArray(sbListings) && sbListings.length > 0) dbListings = sbListings;
            if (Array.isArray(sbBookings) && sbBookings.length > 0) dbBookings = sbBookings;
          } catch (sbErr) {
            console.warn("Supabase initial sync deferred:", sbErr);
          }
        }

        if (!dbListings) {
          dbListings = await atlasMaps.fetchListings();
        }
        if (!dbBookings) {
          dbBookings = await atlasMaps.fetchBookings();
        }

        if (isMounted) {
          if (Array.isArray(dbListings) && dbListings.length > 0) {
            setListings((prev) => {
              const dynamic = prev.filter((item) => item.id.startsWith("pkt-nearby-"));
              return [...dynamic, ...dbListings];
            });
          }
          if (Array.isArray(dbBookings) && dbBookings.length > 0) {
            setBookings(dbBookings);
          }
        }
      } catch (err) {
        console.warn("Initial database sync deferred:", err);
      }
    }
    initDatabaseSync();
    return () => {
      isMounted = false;
    };
  }, [auth?.isSupabaseConfigured]);

  // Fetch persistent chat messages when a chat is opened for a listing
  useEffect(() => {
    if (!chatListing?.id) return;
    let isMounted = true;
    async function loadChatMessages() {
      try {
        let dbMsgs = null;
        if (auth?.isSupabaseConfigured) {
          try {
            dbMsgs = await supabaseDataService.fetchMessages(chatListing.id);
          } catch {}
        }
        if (!dbMsgs || dbMsgs.length === 0) {
          dbMsgs = await atlasMaps.fetchMessages(chatListing.id);
        }

        if (isMounted && Array.isArray(dbMsgs) && dbMsgs.length > 0) {
          setMessages((prev) => ({
            ...prev,
            [chatListing.id]: dbMsgs
          }));
        }
      } catch (err) {
        console.warn("Failed to load chat messages from DB:", err);
      }
    }
    loadChatMessages();
    return () => {
      isMounted = false;
    };
  }, [chatListing, auth?.isSupabaseConfigured]);

  // Sync to localStorage
  useEffect(() => {
    if (user) {
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_KEYS.USER);
    }
  }, [user]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.LISTINGS, JSON.stringify(listings));
  }, [listings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
  }, [bookings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(messages));
  }, [messages]);

  // Mode Transition with liquid SVG wave & Route Protection
  const changeMode = (newMode) => {
    if (newMode === activeMode) return;

    // Route Protection: Prevent unauthorized access to Rent It or Give to Rent dashboards
    if ((newMode === "rent_it" || newMode === "give_to_rent") && !user) {
      setAuthRedirectMode(newMode);
      setAuthInitialMode("signup");
      setShowAuthModal(true);
      return;
    }

    setIsTransitioning(true);
    setTimeout(() => {
      setActiveMode(newMode);
    }, 400);
    setTimeout(() => {
      setIsTransitioning(false);
    }, 900);
  };

  // Auth actions (Supabase Cloud Auth with Local Fallback)
  const signup = async (userData) => {
    if (auth?.isSupabaseConfigured) {
      const result = await auth.signUp({
        fullName: userData.name,
        email: userData.email,
        mobileNumber: userData.phone,
        password: userData.password,
        confirmPassword: userData.confirmPassword,
        role: userData.role || "driver"
      });

      if (!result.isEmailVerificationRequired) {
        setShowAuthModal(false);
        changeMode(authRedirectMode || "purpose_select");
      }
      return result;
    }

    // Local / Atlas cryptographic fallback
    const dbUser = await atlasMaps.signupUser(userData);
    if (!dbUser || !dbUser.id) {
      throw new Error("Registration failed. Please try again.");
    }

    const sessionUser = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      phone: dbUser.phone || "",
      role: dbUser.role || "driver",
      createdAt: dbUser.createdAt,
      lastLoginAt: dbUser.lastLoginAt
    };

    setLocalUser(sessionUser);
    setShowAuthModal(false);
    changeMode(authRedirectMode || "purpose_select");
    return { user: sessionUser, message: "Account created successfully!" };
  };

  const login = async (userData) => {
    if (userData?.authMode === "signup") {
      return signup(userData);
    }

    if (auth?.isSupabaseConfigured) {
      const result = await auth.signIn(userData.email, userData.password);
      setShowAuthModal(false);
      changeMode(authRedirectMode || "purpose_select");
      return result;
    }

    const email = (userData?.email || "").trim().toLowerCase();
    const dbUser = await atlasMaps.loginUser({
      email,
      password: userData?.password,
      authMode: "login"
    });

    if (!dbUser || !dbUser.id) {
      throw new Error("Authentication failed. Please check your credentials.");
    }

    const sessionUser = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      phone: dbUser.phone || "",
      role: dbUser.role || "driver",
      createdAt: dbUser.createdAt,
      lastLoginAt: dbUser.lastLoginAt
    };

    setLocalUser(sessionUser);
    setShowAuthModal(false);
    changeMode(authRedirectMode || "purpose_select");
    return { user: sessionUser };
  };

  const logout = async () => {
    if (auth?.isSupabaseConfigured) {
      await auth.signOut();
    }
    setLocalUser(null);
    try {
      localStorage.removeItem(STORAGE_KEYS.USER);
    } catch {}
    changeMode("landing");
  };

  // Add Listing
  const addListing = async (newListingData) => {
    const listingId = "pkt-" + Date.now().toString(36);
    const parsedLat = parseFloat(newListingData.latitude ?? newListingData.lat);
    const parsedLng = parseFloat(newListingData.longitude ?? newListingData.lng);
    const cleanLat = Number.isFinite(parsedLat) ? Number(parsedLat.toFixed(6)) : 19.0760;
    const cleanLng = Number.isFinite(parsedLng) ? Number(parsedLng.toFixed(6)) : 72.8777;
    const hexCell = newListingData.hexCell || getGlobalHexSpatialIndex(cleanLat, cleanLng);

    const localListing = {
      ...newListingData,
      id: listingId,
      lat: cleanLat,
      lng: cleanLng,
      latitude: cleanLat,
      longitude: cleanLng,
      hexCell,
      schedule: {
        ...(newListingData.schedule || {}),
        hexCell
      },
      rating: 5.0,
      reviewCount: 1,
      isAvailable: true,
      owner: {
        id: user?.id || `own-${Date.now()}`,
        name: user?.name || "Verified Space Host",
        type: "Verified Owner",
        phone: user?.phone || "+91 98200 XXXXX",
        maskedPhone: user?.phone ? `${user.phone.slice(0, 8)}•••••` : "+91 98200 •••••",
        verified: true,
        responseRate: "100%",
        responseTime: "< 5 mins"
      }
    };

    setListings((prev) => [localListing, ...prev]);

    // 1. Prioritize Supabase PostgreSQL if configured
    if (auth?.isSupabaseConfigured) {
      try {
        const sbListing = await supabaseDataService.createListing(localListing, user);
        if (sbListing) {
          setListings((prev) =>
            prev.map((item) => (item.id === listingId ? sbListing : item))
          );
          return sbListing;
        }
      } catch (err) {
        console.warn("Supabase createListing error:", err);
      }
    }

    // 2. Fallback to atlasMaps backend
    try {
      const { latitude: _latDup, longitude: _lngDup, hexCell: _hc, ...backendSafeListing } = localListing;
      const createdInDb = await atlasMaps.createListing({
        ...backendSafeListing,
        hourlyPrice: Number(localListing.hourlyPrice || 50),
        dailyPrice: Number(localListing.dailyPrice || (localListing.hourlyPrice * 8)),
        monthlyPrice: Number(localListing.monthlyPrice || (localListing.hourlyPrice * 120)),
        lat: cleanLat,
        lng: cleanLng
      });
      if (createdInDb && createdInDb.id) {
        const normalizedDb = {
          ...createdInDb,
          lat: Number.isFinite(parseFloat(createdInDb.lat)) ? parseFloat(createdInDb.lat) : cleanLat,
          lng: Number.isFinite(parseFloat(createdInDb.lng)) ? parseFloat(createdInDb.lng) : cleanLng,
          latitude: Number.isFinite(parseFloat(createdInDb.lat)) ? parseFloat(createdInDb.lat) : cleanLat,
          longitude: Number.isFinite(parseFloat(createdInDb.lng)) ? parseFloat(createdInDb.lng) : cleanLng,
          hexCell: createdInDb.schedule?.hexCell || hexCell
        };
        setListings((prev) =>
          prev.map((item) => (item.id === listingId ? normalizedDb : item))
        );
        return normalizedDb;
      }
    } catch (err) {
      console.warn("Backend createListing sync deferred:", err);
    }

    return localListing;
  };

  // Update Listing
  const updateListing = async (id, updatedFields) => {
    setListings((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updatedFields } : item))
    );

    if (auth?.isSupabaseConfigured) {
      try {
        await supabaseDataService.updateListing(id, updatedFields);
        return;
      } catch (err) {
        console.warn("Supabase updateListing error:", err);
      }
    }

    try {
      await atlasMaps.updateListing(id, updatedFields);
    } catch (err) {
      console.warn("Backend updateListing sync deferred:", err);
    }
  };

  // Delete Listing
  const deleteListing = async (id) => {
    setListings((prev) => prev.filter((item) => item.id !== id));

    if (auth?.isSupabaseConfigured) {
      try {
        await supabaseDataService.deleteListing(id);
        return;
      } catch (err) {
        console.warn("Supabase deleteListing error:", err);
      }
    }

    try {
      await atlasMaps.deleteListing(id);
    } catch (err) {
      console.warn("Backend deleteListing sync deferred:", err);
    }
  };

  // Double booking & slot conflict detection
  const hasBookingConflict = (listingId, bookingDate, startTime, endTime) => {
    return bookings.some((b) => {
      if (b.listingId !== listingId || b.status === "cancelled") return false;
      if (b.date !== bookingDate) return false;

      // Check time overlap: (StartA < EndB) and (EndA > StartB)
      return startTime < b.endTime && endTime > b.startTime;
    });
  };

  // Create Booking
  const createBooking = async (bookingData) => {
    // 1. Client-side conflict check for instant feedback
    if (
      hasBookingConflict(
        bookingData.listingId,
        bookingData.date,
        bookingData.startTime,
        bookingData.endTime
      )
    ) {
      throw new Error(
        "Double-booking prevented: This slot is already booked by another driver for this time window. Please pick another time slot."
      );
    }

    // 2. Supabase Atomic Concurrency Locking
    if (auth?.isSupabaseConfigured) {
      try {
        const sbBooking = await supabaseDataService.createBookingAtomic(bookingData);
        if (sbBooking && sbBooking.id) {
          const formatted = {
            id: sbBooking.id,
            userEmail: sbBooking.user_email,
            userName: sbBooking.user_name,
            listingId: sbBooking.listing_id,
            listingTitle: sbBooking.listing_title,
            category: sbBooking.category,
            address: sbBooking.address,
            date: sbBooking.date,
            startTime: sbBooking.start_time,
            endTime: sbBooking.end_time,
            durationHours: Number(sbBooking.duration_hours),
            hourlyRate: Number(sbBooking.hourly_rate),
            rentalAmount: Number(sbBooking.rental_amount),
            platformFee: Number(sbBooking.platform_fee),
            totalAmount: Number(sbBooking.total_amount),
            ownerEarnings: Number(sbBooking.owner_earnings),
            status: sbBooking.status,
            vehicleType: sbBooking.vehicle_type,
            vehicleNumber: sbBooking.vehicle_number,
            ownerName: sbBooking.owner_name,
            ownerPhone: sbBooking.owner_phone,
            pinCode: sbBooking.pin_code,
            qrCode: sbBooking.qr_code,
            bookingCreatedAt: sbBooking.created_at
          };
          setBookings((prev) => [formatted, ...prev]);
          return formatted;
        }
      } catch (err) {
        throw err;
      }
    }

    // 3. Persist to backend database (handles server-side 409 Conflict check)
    try {
      const payload = {
        listingId: bookingData.listingId,
        listingTitle: bookingData.listingTitle,
        userEmail: user?.email || bookingData.userEmail || "",
        userName: user?.name || bookingData.userName || "Customer",
        category: bookingData.category,
        address: bookingData.address,
        date: bookingData.date,
        startTime: bookingData.startTime,
        endTime: bookingData.endTime,
        durationHours: Number(bookingData.durationHours || 1),
        hourlyRate: Number(bookingData.hourlyRate || 50),
        rentalAmount: Number(bookingData.rentalAmount || 50),
        platformFee: Number(bookingData.platformFee || 0),
        totalAmount: Number(bookingData.totalAmount || 50),
        ownerEarnings: Number(bookingData.ownerEarnings || 0),
        vehicleType: bookingData.vehicleType || "four_wheeler",
        vehicleNumber: bookingData.vehicleNumber,
        ownerName: bookingData.ownerName,
        ownerPhone: bookingData.ownerPhone
      };

      const dbBooking = await atlasMaps.createBooking(payload);
      if (dbBooking && dbBooking.id) {
        setBookings((prev) => [dbBooking, ...prev]);
        return dbBooking;
      }
    } catch (err) {
      if (err.status === 409 || err.message?.includes("already booked")) {
        throw err;
      }
      console.warn("Backend createBooking failed, falling back to local booking:", err);
    }

    // Offline / fallback creation
    const newBooking = {
      ...bookingData,
      id: "PKT-" + Math.floor(1000 + Math.random() * 9000),
      pinCode: Math.floor(1000 + Math.random() * 9000).toString(),
      status: "confirmed",
      bookingCreatedAt: new Date().toISOString(),
      qrCode: `PKT-${Date.now()}-CONFIRMED`
    };

    setBookings((prev) => [newBooking, ...prev]);
    return newBooking;
  };

  // Cancel Booking
  const cancelBooking = async (bookingId) => {
    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? { ...b, status: "cancelled" } : b))
    );

    if (auth?.isSupabaseConfigured) {
      try {
        await supabaseDataService.cancelBooking(bookingId);
        return;
      } catch (err) {
        console.warn("Supabase cancelBooking error:", err);
      }
    }

    try {
      await atlasMaps.cancelBooking(bookingId);
    } catch (err) {
      console.warn("Backend cancelBooking sync deferred:", err);
    }
  };

  // Send Chat Message
  const sendChatMessage = async (listingId, text) => {
    if (!text.trim()) return;

    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const newMsg = {
      id: "msg-" + Date.now(),
      sender: "customer",
      senderName: user?.name || "Customer",
      text,
      timestamp: timeStr,
      date: "Today"
    };

    setMessages((prev) => {
      const existing = prev[listingId] || [];
      return {
        ...prev,
        [listingId]: [...existing, newMsg]
      };
    });

    if (auth?.isSupabaseConfigured) {
      try {
        await supabaseDataService.sendChatMessage({
          listingId,
          sender: "customer",
          senderName: user?.name || "Customer",
          text,
          timestamp: timeStr,
          userId: user?.id
        });
        return;
      } catch (err) {
        console.warn("Supabase sendChatMessage error:", err);
      }
    }

    try {
      await atlasMaps.sendChatMessage(listingId, {
        sender: "customer",
        senderName: user?.name || "Customer",
        text,
        timestamp: timeStr,
        date: "Today"
      });
    } catch (err) {
      console.warn("Backend chat message send deferred:", err);
    }
  };

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        isAuthenticated: !!user,
        activeMode,
        setActiveMode,
        changeMode,
        isTransitioning,
        showAuthModal,
        setShowAuthModal,
        authInitialMode,
        setAuthInitialMode,
        authRedirectMode,
        setAuthRedirectMode,
        signup,
        login,
        logout,
        listings,
        setListings,
        addListing,
        updateListing,
        deleteListing,
        bookings,
        createBooking,
        cancelBooking,
        hasBookingConflict,
        messages,
        sendChatMessage,
        selectedListing,
        setSelectedListing,
        bookingListing,
        setBookingListing,
        chatListing,
        setChatListing,
        callListing,
        setCallListing,
        showMyBookings,
        setShowMyBookings,
        showAddListing,
        setShowAddListing,
        showAIAssistant,
        setShowAIAssistant,
        userLocation,
        setUserLocation,
        setNearbyDynamicSpots
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
