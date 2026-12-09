import React, { createContext, useContext, useState, useEffect } from "react";
import { INITIAL_SAMPLE_LISTINGS } from "../data/sampleListings";
import { atlasMaps } from "../services/atlasMapsClient";
import { apiClient, clearStoredToken } from "../services/apiClient";
import { fetchNearbyOfficialParking } from "../services/officialParkingService";
import {
  getGlobalSpatialIndex,
  calculateHaversineDistanceKm
} from "../utils/spatialSearch";
import { useAuth } from "./AuthContext";
import {
  sanitizeText,
  sanitizeImageUrl,
  isValidCoordinate,
  clampNumber,
  enforceActionCooldown,
  generateSecureGatePin,
  isAuthorizedListingOwnerForUser,
  canUserCancelBooking,
  canUserCheckInBooking
} from "../utils/security";
import {
  STORAGE_KEYS_NAV,
  getInitialActiveTab,
  parseTabFromHash,
  modeToTab,
  tabToMode,
  safeGetSessionItem,
  safeSetSessionItem,
  syncUrlHashForTab
} from "../utils/navigationPersistence";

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

const STALE_USER_KEYS = [
  STORAGE_KEYS.USER,
  "parkit_demo_user",
  "parkit_user",
  "demo_user"
];

function clearStaleLocalUserKeys() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    STALE_USER_KEYS.forEach((key) => window.localStorage.removeItem(key));
  } catch {}
}

export function AppProvider({ children }) {
  // Cloudflare Worker Auth context integration
  const auth = useAuth();
  const authLoading = Boolean(auth?.loading);

  // Explicit unauthenticated default (never auto-login a demo/cached profile on load)
  const [localUser, setLocalUser] = useState(null);

  // Unified user object: derived from verified JWT /me profile when Worker API is configured
  const user = auth?.isApiConfigured
    ? auth?.user
      ? {
          id: auth.profile?.id || auth.user.id,
          name:
            auth.profile?.full_name ||
            auth.user.full_name ||
            auth.user.email?.split("@")[0] ||
            "PARKIT User",
          email: auth.profile?.email || auth.user.email,
          phone: auth.profile?.phone || auth.user.phone || "",
          role:
            auth.profile?.role ||
            (auth.user.role === "owner" ? "owner" : auth.user.role === "admin" ? "admin" : "driver"),
          createdAt: auth.profile?.created_at || auth.user.created_at
        }
      : null
    : localUser;

  const setUser = (newUser) => {
    setLocalUser(newUser);
  };

  // Current view mode: 'landing' | 'purpose_select' | 'rent_it' | 'give_to_rent'
  const initialTabRef = React.useRef(null);
  if (initialTabRef.current === null) {
    initialTabRef.current = getInitialActiveTab();
  }

  const [activeMode, setActiveModeState] = useState(() => {
    const savedLastMode = safeGetSessionItem(STORAGE_KEYS_NAV.LAST_MODE);
    return tabToMode(initialTabRef.current, savedLastMode || "landing");
  });

  const pendingBookingsRestoreRef = React.useRef(initialTabRef.current === "bookings");
  const authLoadingRef = React.useRef(authLoading);
  authLoadingRef.current = authLoading;
  const userIdRef = React.useRef(user?.id || null);
  userIdRef.current = user?.id || null;
  const activeModeRef = React.useRef(activeMode);
  activeModeRef.current = activeMode;

  const setActiveMode = React.useCallback((nextMode, { replaceHash = false } = {}) => {
    setActiveModeState(nextMode);
    const nextTab = modeToTab(nextMode);
    safeSetSessionItem(STORAGE_KEYS_NAV.LAST_MODE, nextMode);
    safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, nextTab);
    if (
      typeof window !== "undefined" &&
      (safeGetSessionItem(STORAGE_KEYS_NAV.INTRO_SEEN) === "true" || parseTabFromHash(window.location.hash))
    ) {
      syncUrlHashForTab(nextTab, { replace: replaceHash });
    }
  }, []);

  const [showAuthModal, setShowAuthModalState] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState("signup"); // 'signup' | 'login'
  const [authRedirectMode, setAuthRedirectMode] = useState("purpose_select");

  const setShowAuthModal = (nextOpen) => {
    setShowAuthModalState(Boolean(nextOpen));
  };

  // Double-stairs page transition trigger state
  const MODE_SWITCH_DELAY_MS = 700;
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [transitionKey, setTransitionKey] = useState(0);
  const latestTransitionKeyRef = React.useRef(0);
  const modeSwitchTimerRef = React.useRef(null);

  useEffect(() => {
    return () => {
      if (modeSwitchTimerRef.current) {
        clearTimeout(modeSwitchTimerRef.current);
      }
    };
  }, []);

  const triggerModeTransition = React.useCallback(() => {
    const nextKey = latestTransitionKeyRef.current + 1;
    latestTransitionKeyRef.current = nextKey;
    setTransitionKey(nextKey);
    setIsTransitioning(true);
    return nextKey;
  }, []);

  const clearModeTransition = React.useCallback((completedKey = null) => {
    if (completedKey !== null && completedKey !== latestTransitionKeyRef.current) {
      return;
    }
    setIsTransitioning(false);
  }, []);

  // Listings state with persistence
  const [listings, setListings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LISTINGS);
      return saved ? JSON.parse(saved) : INITIAL_SAMPLE_LISTINGS;
    } catch {
      return INITIAL_SAMPLE_LISTINGS;
    }
  });

  // Bookings & messages start empty until an authenticated session is loaded
  const [bookings, setBookings] = useState(DEFAULT_BOOKINGS);

  const [messages, setMessages] = useState(DEFAULT_MESSAGES);

  // Modals (protected modals require an authenticated user before opening)
  const [selectedListing, setSelectedListing] = useState(null);
  const [bookingListing, setBookingListingState] = useState(null);
  const [chatListing, setChatListingState] = useState(null);
  const [callListing, setCallListingState] = useState(null);
  const [showMyBookings, setShowMyBookingsState] = useState(false);
  const [showAddListing, setShowAddListingState] = useState(false);
  const [showAIAssistant, setShowAIAssistant] = useState(false);

  const requireAuthenticatedModal = (mode = "signup", redirectMode = activeMode) => {
    if (redirectMode) setAuthRedirectMode(redirectMode);
    setAuthInitialMode(mode);
    setShowAuthModalState(true);
  };

  const setBookingListing = (listing) => {
    if (listing && !user) {
      requireAuthenticatedModal("signup");
      return;
    }
    setBookingListingState(listing);
  };

  const setChatListing = (listing) => {
    if (listing && !user) {
      requireAuthenticatedModal("signup");
      return;
    }
    setChatListingState(listing);
  };

  const setCallListing = (listing) => {
    if (listing && !user) {
      requireAuthenticatedModal("signup");
      return;
    }
    setCallListingState(listing);
  };

  const setShowMyBookings = (open) => {
    const shouldOpen = Boolean(open);
    if (shouldOpen && !user) {
      requireAuthenticatedModal("login");
      return;
    }
    setShowMyBookingsState(shouldOpen);
    if (shouldOpen) {
      safeSetSessionItem(STORAGE_KEYS_NAV.LAST_MODE, activeMode);
      safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, "bookings");
      syncUrlHashForTab("bookings");
    } else {
      const underlyingTab = modeToTab(activeMode);
      safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, underlyingTab);
      if (
        typeof window !== "undefined" &&
        (safeGetSessionItem(STORAGE_KEYS_NAV.INTRO_SEEN) === "true" || parseTabFromHash(window.location.hash))
      ) {
        syncUrlHashForTab(underlyingTab);
      }
    }
  };

  const setShowAddListing = (open) => {
    if (open && !user) {
      requireAuthenticatedModal("signup", "give_to_rent");
      return;
    }
    setShowAddListingState(Boolean(open));
  };
  // Selected search location & radius state (default 5 km) + regional results
  const [userLocation, setUserLocation] = useState(null);
  const [selectedLocation, setSelectedLocation] = useState({
    lat: 19.0760,
    lng: 72.8777,
    label: "Mumbai, Maharashtra",
    isLiveLocation: false
  });
  const [searchRadiusKm, setSearchRadiusKm] = useState(5);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState("all");
  const [regionalListings, setRegionalListings] = useState(null);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [officialListings, setOfficialListings] = useState([]);
  const [officialProvider, setOfficialProvider] = useState("");
  const [isLoadingOfficialSpots, setIsLoadingOfficialSpots] = useState(false);
  const [savedSpotIds, setSavedSpotIds] = useState([]);
  const locationRequestSeqRef = React.useRef(0);

  const loadNearbyOfficialParking = React.useCallback(async (coords, radiusMeters = 5000) => {
    if (!coords || !isValidCoordinate(coords.lat, coords.lng)) return [];
    setIsLoadingOfficialSpots(true);
    try {
      const res = await fetchNearbyOfficialParking({
        lat: coords.lat,
        lng: coords.lng,
        radiusMeters
      });
      setOfficialListings(Array.isArray(res.spots) ? res.spots : []);
      setOfficialProvider(res.provider || "");
      return res.spots || [];
    } catch {
      return [];
    } finally {
      setIsLoadingOfficialSpots(false);
    }
  }, []);

  /**
   * Select a new Pan-India location or GPS pin, clear stale previous-city markers immediately,
   * query Supabase listings in bounding box + free Overpass official lots within radiusKm.
   */
  const selectSearchLocation = React.useCallback(
    async (nextLoc, radiusKmOverride = null) => {
      if (!nextLoc || !isValidCoordinate(nextLoc.lat, nextLoc.lng)) return;
      const effectiveRadiusKm = clampNumber(
        radiusKmOverride !== null ? radiusKmOverride : searchRadiusKm,
        1,
        50,
        5
      );
      const cleanLoc = {
        lat: Number(parseFloat(nextLoc.lat).toFixed(6)),
        lng: Number(parseFloat(nextLoc.lng).toFixed(6)),
        label: sanitizeText(nextLoc.label || "Selected Location", { maxLength: 140 }),
        isLiveLocation: Boolean(nextLoc.isLiveLocation),
        searchSeq: Date.now()
      };

      const requestId = ++locationRequestSeqRef.current;

      // Clear stale markers/selection from previous city immediately
      setSelectedLocation(cleanLoc);
      if (cleanLoc.isLiveLocation) {
        setUserLocation({ lat: cleanLoc.lat, lng: cleanLoc.lng });
      }
      setSelectedListing(null);
      setOfficialListings([]);
      setIsSearchingLocation(true);
      setIsLoadingOfficialSpots(true);

      try {
        const [workerListings, officialRes] = await Promise.all([
          auth?.isApiConfigured
            ? apiClient.getListings().catch(() => null)
            : Promise.resolve(null),
          fetchNearbyOfficialParking({
            lat: cleanLoc.lat,
            lng: cleanLoc.lng,
            radiusMeters: effectiveRadiusKm * 1000
          })
        ]);

        if (requestId !== locationRequestSeqRef.current) return;

        if (Array.isArray(workerListings)) {
          const nearbyMatches = workerListings
            .map((spot) => {
              const distKm = calculateHaversineDistanceKm(cleanLoc.lat, cleanLoc.lng, spot.lat, spot.lng);
              return {
                ...spot,
                distanceKm: distKm,
                distanceMeters: Math.round(distKm * 1000)
              };
            })
            .filter((spot) => spot.distanceKm <= effectiveRadiusKm)
            .sort((a, b) => a.distanceKm - b.distanceKm);
          setRegionalListings(nearbyMatches);
        } else {
          setRegionalListings(null);
        }

        setOfficialListings(Array.isArray(officialRes?.spots) ? officialRes.spots : []);
        setOfficialProvider(officialRes?.provider || "");
      } catch {
        if (requestId === locationRequestSeqRef.current) {
          setOfficialListings([]);
        }
      } finally {
        if (requestId === locationRequestSeqRef.current) {
          setIsSearchingLocation(false);
          setIsLoadingOfficialSpots(false);
        }
      }
    },
    [searchRadiusKm, auth?.isApiConfigured]
  );

  // Update search radius cleanly while staying anchored on selectedLocation
  const updateSearchRadiusKm = React.useCallback(
    async (newRadiusKm) => {
      const safeRadius = clampNumber(newRadiusKm, 1, 50, 5);
      setSearchRadiusKm(safeRadius);
      if (isValidCoordinate(selectedLocation?.lat, selectedLocation?.lng)) {
        await selectSearchLocation(selectedLocation, safeRadius);
      }
    },
    [selectedLocation, selectSearchLocation]
  );

  const toggleSaveSpot = (spotId) => {
    if (!user?.id) {
      requireAuthenticatedModal("login");
      return;
    }
    const cleanId = sanitizeText(spotId, { maxLength: 96 });
    if (!cleanId) return;
    setSavedSpotIds((prev) => {
      const exists = prev.includes(cleanId);
      const next = exists ? prev.filter((id) => id !== cleanId) : [...prev, cleanId];
      try {
        localStorage.setItem(`parkit_saved_spots_${user.id}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Helper to cleanly merge/update dynamically generated nearby listings without duplicates
  const setNearbyDynamicSpots = (spots) => {
    setListings((prev) => {
      const nonDynamic = prev.filter((item) => !item.id.startsWith("pkt-nearby-"));
      return [...spots, ...nonDynamic];
    });
  };

  // Sync with Cloudflare Worker D1 (prioritized) or local fallback on mount
  useEffect(() => {
    let isMounted = true;
    async function initDatabaseSync() {
      try {
        let dbListings = null;
        let dbBookings = null;

        if (auth?.isApiConfigured) {
          try {
            dbListings = await apiClient.getListings();
            const listingMap = new Map(
              (Array.isArray(dbListings) ? dbListings : []).map((l) => [String(l.id), l])
            );
            if (auth?.user?.id) {
              dbBookings = await apiClient.getBookings(listingMap);
            }
          } catch (apiErr) {
            console.warn("Worker API initial sync deferred:", apiErr);
          }
        }

        if (!dbListings && !auth?.isApiConfigured) {
          dbListings = await atlasMaps.fetchListings();
        }
        if (!dbBookings && !auth?.isApiConfigured && auth?.user?.email) {
          dbBookings = await atlasMaps.fetchBookings(auth.user.email);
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
  }, [auth?.isApiConfigured, auth?.user?.id]);

  // Fetch chat messages when chat is opened
  useEffect(() => {
    if (!chatListing?.id) return;
    let isMounted = true;
    async function loadChatMessages() {
      try {
        const dbMsgs = await atlasMaps.fetchMessages(chatListing.id);
        if (isMounted && Array.isArray(dbMsgs) && dbMsgs.length > 0) {
          setMessages((prev) => ({
            ...prev,
            [chatListing.id]: dbMsgs
          }));
        }
      } catch (err) {
        console.warn("Failed to load chat messages:", err);
      }
    }
    loadChatMessages();
    return () => {
      isMounted = false;
    };
  }, [chatListing]);

  // Enforce clean unauthenticated state & restore pending bookings modal ONLY after auth restoration finishes
  const userId = user?.id || null;
  useEffect(() => {
    clearStaleLocalUserKeys();
    if (authLoading) {
      return;
    }

    if (!userId) {
      pendingBookingsRestoreRef.current = false;
      setBookings([]);
      setMessages({});
      setSavedSpotIds([]);
      setBookingListingState(null);
      setChatListingState(null);
      setCallListingState(null);
      setShowMyBookingsState(false);
      setShowAddListingState(false);
      try {
        localStorage.removeItem(STORAGE_KEYS.BOOKINGS);
        localStorage.removeItem(STORAGE_KEYS.MESSAGES);
      } catch {}
      if (activeMode !== "landing") {
        setActiveModeState("landing");
        safeSetSessionItem(STORAGE_KEYS_NAV.LAST_MODE, "landing");
        safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, "explore");
        if (typeof window !== "undefined" && parseTabFromHash(window.location.hash)) {
          syncUrlHashForTab("explore", { replace: true });
        }
      }
    } else {
      try {
        const rawSaved = localStorage.getItem(`parkit_saved_spots_${userId}`);
        if (rawSaved) {
          const parsed = JSON.parse(rawSaved);
          if (Array.isArray(parsed)) setSavedSpotIds(parsed);
        }
      } catch {}

      if (pendingBookingsRestoreRef.current) {
        pendingBookingsRestoreRef.current = false;
        setShowMyBookingsState(true);
        safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, "bookings");
        syncUrlHashForTab("bookings", { replace: true });
      }
    }
  }, [authLoading, userId, activeMode, setActiveMode]);

  // Listen to browser Back/Forward hash changes to switch tabs cleanly without re-running full preloader
  useEffect(() => {
    const handleHashChange = () => {
      const currentHash = window.location.hash || "";
      const tab = parseTabFromHash(currentHash);
      if (!tab) return;

      if (tab === "bookings") {
        if (authLoadingRef.current) {
          pendingBookingsRestoreRef.current = true;
          return;
        }
        if (!userIdRef.current) {
          requireAuthenticatedModal("login");
          return;
        }
        safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, "bookings");
        setShowMyBookingsState(true);
        return;
      }

      const nextMode = tabToMode(tab, activeModeRef.current);
      setShowMyBookingsState(false);
      if (nextMode !== activeModeRef.current) {
        if (
          !authLoadingRef.current &&
          !userIdRef.current &&
          (nextMode === "rent_it" || nextMode === "give_to_rent" || nextMode === "purpose_select")
        ) {
          setAuthRedirectMode(nextMode);
          setAuthInitialMode("signup");
          setShowAuthModalState(true);
          return;
        }
        setActiveModeState(nextMode);
        safeSetSessionItem(STORAGE_KEYS_NAV.LAST_MODE, nextMode);
      }
      safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, tab);
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.LISTINGS, JSON.stringify(listings));
  }, [listings]);

  useEffect(() => {
    if (!userId) return;
    try {
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    } catch {}
  }, [bookings, userId]);

  useEffect(() => {
    if (!userId) return;
    try {
      localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(messages));
    } catch {}
  }, [messages, userId]);

  // Route Protection & Synced Mode Switch Behind Double-Stairs Curtain
  const changeMode = (newMode, options = {}) => {
    const { bypassAuthGate = false, skipTransition = false } = options;
    if (newMode === activeMode && !showMyBookings) return;

    // Route Protection: Prevent unauthorized access to protected views/dashboards
    if (
      !bypassAuthGate &&
      (newMode === "rent_it" || newMode === "give_to_rent" || newMode === "purpose_select") &&
      !user
    ) {
      setAuthRedirectMode(newMode);
      setAuthInitialMode("signup");
      setShowAuthModalState(true);
      return;
    }

    safeSetSessionItem(STORAGE_KEYS_NAV.INTRO_SEEN, "true");
    setShowMyBookingsState(false);

    if (skipTransition) {
      if (modeSwitchTimerRef.current) {
        clearTimeout(modeSwitchTimerRef.current);
        modeSwitchTimerRef.current = null;
      }
      setActiveMode(newMode);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      return;
    }

    triggerModeTransition();
    if (modeSwitchTimerRef.current) {
      clearTimeout(modeSwitchTimerRef.current);
    }
    modeSwitchTimerRef.current = setTimeout(() => {
      modeSwitchTimerRef.current = null;
      setActiveMode(newMode);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }, MODE_SWITCH_DELAY_MS);
  };

  // Auth actions (Cloudflare Worker API with Local Fallback)
  const signup = async (userData) => {
    if (auth?.isApiConfigured) {
      const result = await auth.signUp({
        fullName: userData.name,
        email: userData.email,
        birthDate: userData.birthDate,
        mobileNumber: userData.phone,
        password: userData.password,
        confirmPassword: userData.confirmPassword,
        role: userData.role || "driver"
      });

      setShowAuthModalState(false);
      changeMode(authRedirectMode || "purpose_select", { bypassAuthGate: true });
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
    setShowAuthModalState(false);
    changeMode(authRedirectMode || "purpose_select", { bypassAuthGate: true });
    return { user: sessionUser, message: "Account created successfully!" };
  };

  const login = async (userData) => {
    if (userData?.authMode === "signup") {
      return signup(userData);
    }

    if (auth?.isApiConfigured) {
      const result = await auth.signIn(userData.email, userData.password);
      setShowAuthModalState(false);
      changeMode(authRedirectMode || "purpose_select", { bypassAuthGate: true });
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
    setShowAuthModalState(false);
    changeMode(authRedirectMode || "purpose_select", { bypassAuthGate: true });
    return { user: sessionUser };
  };

  const loginWithGoogle = async (payload) => {
    if (!auth?.isApiConfigured) {
      throw new Error("Configure VITE_API_URL in .env to enable Google Sign-In.");
    }
    const result = await auth.signInWithGoogle(payload);
    setShowAuthModalState(false);
    changeMode(authRedirectMode || "purpose_select", { bypassAuthGate: true });
    return result;
  };

  const verifyActiveSession = async () => {
    if (!user?.id) {
      setAuthInitialMode("login");
      setShowAuthModalState(true);
      throw new Error("Authentication required: Please log in to continue.");
    }
    if (auth?.isApiConfigured) {
      try {
        const res = await apiClient.getMe();
        const sessionUser = res?.user;
        if (!sessionUser?.id) {
          throw new Error("Session unavailable.");
        }
        return {
          ...user,
          id: sessionUser.id,
          email: sessionUser.email || user.email,
          role: sessionUser.role || user.role
        };
      } catch (err) {
        if (err?.status === 401) {
          clearStoredToken();
          setLocalUser(null);
          setAuthInitialMode("login");
          setShowAuthModalState(true);
          throw new Error("Your session has expired. Please log in again.");
        }
        throw err;
      }
    }
    return user;
  };

  const isAuthorizedListingOwner = (targetListing, verifiedUser) =>
    isAuthorizedListingOwnerForUser(targetListing, verifiedUser, {
      allowAdmin: Boolean(auth?.isApiConfigured && user?.role === "admin")
    });

  const logout = async () => {
    if (auth?.isApiConfigured) {
      await auth.signOut();
    } else {
      clearStoredToken();
    }
    setLocalUser(null);
    setBookings([]);
    setMessages({});
    clearStaleLocalUserKeys();
    try {
      localStorage.removeItem(STORAGE_KEYS.BOOKINGS);
      localStorage.removeItem(STORAGE_KEYS.MESSAGES);
    } catch {}
    changeMode("landing");
    setAuthInitialMode("signup");
    setShowAuthModalState(true);
  };

  // Add Listing (requires active verified session + sanitization + cooldown)
  const addListing = async (newListingData) => {
    const verifiedUser = await verifyActiveSession();
    enforceActionCooldown("add_listing", 3000);

    const listingId = "pkt-" + Date.now().toString(36);
    const parsedLat = parseFloat(newListingData.latitude ?? newListingData.lat);
    const parsedLng = parseFloat(newListingData.longitude ?? newListingData.lng);
    if (!isValidCoordinate(parsedLat, parsedLng)) {
      throw new Error("Invalid geographic coordinates provided.");
    }

    const cleanLat = Number(parsedLat.toFixed(6));
    const cleanLng = Number(parsedLng.toFixed(6));
    const spatialCell = newListingData.spatialCell || getGlobalSpatialIndex(cleanLat, cleanLng);

    const cleanTitle = sanitizeText(newListingData.title, { maxLength: 100 });
    const cleanLocality = sanitizeText(newListingData.locality, { maxLength: 120 });
    const cleanAddress = sanitizeText(newListingData.address || `${cleanLocality}, India`, { maxLength: 200 });
    if (!cleanTitle || !cleanLocality || !cleanAddress) {
      throw new Error("Title, locality, and street address are required.");
    }

    const hourlyPrice = clampNumber(newListingData.hourlyPrice, 20, 5000, 50);
    const dailyPrice = clampNumber(newListingData.dailyPrice, 150, 25000, hourlyPrice * 8);
    const monthlyPrice = clampNumber(newListingData.monthlyPrice, 1000, 250000, hourlyPrice * 120);
    const safeImage = sanitizeImageUrl(newListingData.image);

    const localListing = {
      ...newListingData,
      id: listingId,
      title: cleanTitle,
      locality: cleanLocality,
      address: cleanAddress,
      hourlyPrice,
      dailyPrice,
      monthlyPrice,
      image: safeImage,
      images: [safeImage],
      description: sanitizeText(
        newListingData.description || "Verified parking bay listed by owner on PARKIT marketplace.",
        { maxLength: 500, allowNewlines: true }
      ),
      lat: cleanLat,
      lng: cleanLng,
      latitude: cleanLat,
      longitude: cleanLng,
      spatialCell,
      ownerId: verifiedUser.id,
      schedule: {
        ...(newListingData.schedule || {}),
        spatialCell
      },
      rating: 5.0,
      reviewCount: 1,
      isAvailable: true,
      owner: {
        id: verifiedUser.id,
        name: sanitizeText(verifiedUser.name || "Verified Space Host", { maxLength: 80 }),
        type: "Verified Owner",
        phone: verifiedUser.phone || "+91 98200 XXXXX",
        maskedPhone: verifiedUser.phone ? `${verifiedUser.phone.slice(0, 8)}•••••` : "+91 98200 •••••",
        verified: true,
        responseRate: "100%",
        responseTime: "< 5 mins"
      }
    };

    // 1. Prioritize Cloudflare Worker D1 when configured
    if (auth?.isApiConfigured) {
      const createdListing = await apiClient.createListing(localListing, verifiedUser);
      if (createdListing) {
        setListings((prev) => [createdListing, ...prev]);
        if (isValidCoordinate(selectedLocation?.lat, selectedLocation?.lng)) {
          const distKm = calculateHaversineDistanceKm(
            selectedLocation.lat,
            selectedLocation.lng,
            createdListing.lat,
            createdListing.lng
          );
          if (distKm <= searchRadiusKm) {
            setRegionalListings((prev) =>
              Array.isArray(prev)
                ? [{ ...createdListing, distanceKm: distKm, distanceMeters: Math.round(distKm * 1000) }, ...prev]
                : prev
            );
          }
        }
        return createdListing;
      }
    }

    setListings((prev) => [localListing, ...prev]);

    // 2. Fallback to atlasMaps backend
    try {
      const { latitude: _latDup, longitude: _lngDup, spatialCell: _sc, ownerId: _oi, ...backendSafeListing } = localListing;
      const createdInDb = await atlasMaps.createListing({
        ...backendSafeListing,
        hourlyPrice,
        dailyPrice,
        monthlyPrice,
        lat: cleanLat,
        lng: cleanLng
      });
      if (createdInDb && createdInDb.id) {
        const normalizedDb = {
          ...createdInDb,
          ownerId: verifiedUser.id,
          lat: isValidCoordinate(createdInDb.lat, createdInDb.lng) ? parseFloat(createdInDb.lat) : cleanLat,
          lng: isValidCoordinate(createdInDb.lat, createdInDb.lng) ? parseFloat(createdInDb.lng) : cleanLng,
          latitude: isValidCoordinate(createdInDb.lat, createdInDb.lng) ? parseFloat(createdInDb.lat) : cleanLat,
          longitude: isValidCoordinate(createdInDb.lat, createdInDb.lng) ? parseFloat(createdInDb.lng) : cleanLng,
          spatialCell: createdInDb.schedule?.spatialCell || spatialCell
        };
        setListings((prev) =>
          prev.map((item) => (item.id === listingId ? normalizedDb : item))
        );
        return normalizedDb;
      }
    } catch {}

    return localListing;
  };

  // Update Listing (requires verified session & ownership/admin check)
  const updateListing = async (id, updatedFields) => {
    const verifiedUser = await verifyActiveSession();
    const target = listings.find((item) => item.id === id);
    if (!isAuthorizedListingOwner(target, verifiedUser)) {
      throw new Error("Unauthorized: You can only update your own parking spaces.");
    }

    const prevListings = listings;
    setListings((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updatedFields } : item))
    );

    if (auth?.isApiConfigured) {
      try {
        const mergedSchedule = updatedFields.schedule
          ? {
              ...(target?.schedule || {}),
              ...updatedFields.schedule,
              locality: target?.locality,
              description: target?.description,
              category: target?.category,
              vehicleTypes: target?.vehicleTypes,
              ownerName: target?.owner?.name,
              ownerMaskedPhone: target?.owner?.maskedPhone
            }
          : undefined;
        await apiClient.updateListing(id, {
          ...updatedFields,
          ...(mergedSchedule ? { schedule: mergedSchedule } : {})
        });
        return;
      } catch (err) {
        setListings(prevListings);
        throw err;
      }
    }

    try {
      await atlasMaps.updateListing(id, updatedFields);
    } catch {}
  };

  // Delete Listing (requires verified session & ownership/admin check; clears listings + regionalListings)
  const deleteListing = async (id) => {
    const verifiedUser = await verifyActiveSession();
    const targetId = String(id);
    const target =
      listings.find((item) => String(item.id) === targetId) ||
      (Array.isArray(regionalListings)
        ? regionalListings.find((item) => String(item.id) === targetId)
        : null);

    if (target && !isAuthorizedListingOwner(target, verifiedUser)) {
      throw new Error("Unauthorized: You can only delete your own parking spaces.");
    }

    if (auth?.isApiConfigured) {
      await apiClient.deleteListing(id);
    } else {
      try {
        await atlasMaps.deleteListing(id);
      } catch {}
    }

    setListings((prev) => prev.filter((item) => String(item.id) !== targetId));
    setRegionalListings((prev) =>
      Array.isArray(prev) ? prev.filter((item) => String(item.id) !== targetId) : prev
    );
    setSelectedListing((prev) =>
      prev && String(prev.id) === targetId ? null : prev
    );
    setSavedSpotIds((prev) => {
      const next = prev.filter((spotId) => String(spotId) !== targetId);
      try {
        if (user?.id) {
          localStorage.setItem(`parkit_saved_spots_${user.id}`, JSON.stringify(next));
        }
      } catch {}
      return next;
    });
  };

  // Double booking & slot conflict detection
  const hasBookingConflict = (listingId, bookingDate, startTime, endTime) => {
    return bookings.some((b) => {
      if (b.listingId !== listingId || b.status === "cancelled") return false;
      if (b.date !== bookingDate) return false;
      return startTime < b.endTime && endTime > b.startTime;
    });
  };

  // Create Booking (requires active verified session + conflict checks + cooldown)
  const createBooking = async (bookingData) => {
    const verifiedUser = await verifyActiveSession();
    enforceActionCooldown("create_booking", 2500);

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

    // 2. Cloudflare Worker Atomic Batch Booking
    if (auth?.isApiConfigured) {
      const listingMap = new Map(listings.map((l) => [String(l.id), l]));
      const createdBooking = await apiClient.createBooking(
        { ...bookingData, userId: verifiedUser.id },
        listingMap
      );
      if (createdBooking && createdBooking.id) {
        setBookings((prev) => [createdBooking, ...prev]);
        return createdBooking;
      }
    }

    // 3. Persist to fallback (never trust client-submitted 'paid' status)
    const paymentMethod = ["upi", "pay_at_location"].includes(bookingData.paymentMethod)
      ? bookingData.paymentMethod
      : "pay_at_location";
    const paymentStatus =
      paymentMethod === "upi" ? "pending_verification" : "pending_at_gate";
    const transactionId = bookingData.transactionId
      ? sanitizeText(bookingData.transactionId, { maxLength: 64 })
      : null;

    const sanitizedPayload = {
      listingId: sanitizeText(bookingData.listingId, { maxLength: 64 }),
      listingTitle: sanitizeText(bookingData.listingTitle, { maxLength: 100 }),
      userId: verifiedUser.id,
      userEmail: verifiedUser.email || "",
      userName: sanitizeText(verifiedUser.name || "Customer", { maxLength: 80 }),
      category: sanitizeText(bookingData.category || "commercial", { maxLength: 32 }),
      address: sanitizeText(bookingData.address || "", { maxLength: 200 }),
      date: sanitizeText(bookingData.date, { maxLength: 16 }),
      startTime: sanitizeText(bookingData.startTime, { maxLength: 8 }),
      endTime: sanitizeText(bookingData.endTime, { maxLength: 8 }),
      durationHours: clampNumber(bookingData.durationHours, 0.5, 720, 1),
      hourlyRate: clampNumber(bookingData.hourlyRate, 20, 50000, 50),
      rentalAmount: clampNumber(bookingData.rentalAmount, 20, 5000000, 50),
      platformFee: clampNumber(bookingData.platformFee, 0, 1000000, 0),
      gstAmount: clampNumber(bookingData.gstAmount, 0, 500000, 0),
      totalAmount: clampNumber(bookingData.totalAmount, 20, 5000000, 50),
      ownerEarnings: clampNumber(bookingData.ownerEarnings, 0, 5000000, 0),
      paymentMethod,
      paymentStatus,
      transactionId,
      vehicleType: sanitizeText(bookingData.vehicleType || "four_wheeler", { maxLength: 32 }),
      vehicleNumber: sanitizeText(bookingData.vehicleNumber || "", { maxLength: 15 }),
      ownerName: sanitizeText(bookingData.ownerName || "Host", { maxLength: 80 }),
      ownerPhone: sanitizeText(bookingData.ownerPhone || "", { maxLength: 20 })
    };

    try {
      const dbBooking = await atlasMaps.createBooking(sanitizedPayload);
      if (dbBooking && dbBooking.id) {
        setBookings((prev) => [dbBooking, ...prev]);
        return dbBooking;
      }
    } catch (err) {
      if (err.status === 409 || err.message?.includes("already booked")) {
        throw err;
      }
    }

    // Offline / fallback creation
    const fallbackPin = generateSecureGatePin();
    const newBooking = {
      ...sanitizedPayload,
      id: "PKT-" + generateSecureGatePin(),
      pinCode: fallbackPin,
      gatePin: fallbackPin,
      licensePlate: sanitizedPayload.vehicleNumber,
      status: "confirmed",
      bookingCreatedAt: new Date().toISOString(),
      qrCode: `PKT-${Date.now()}-CONFIRMED`
    };

    setBookings((prev) => [newBooking, ...prev]);
    return newBooking;
  };

  const refreshBookings = React.useCallback(async () => {
    if (!auth?.isApiConfigured || !user?.id) return null;
    const listingMap = new Map(listings.map((l) => [String(l.id), l]));
    const apiBookings = await apiClient.getBookings(listingMap);
    if (Array.isArray(apiBookings)) {
      setBookings(apiBookings);
    }
    return apiBookings;
  }, [auth?.isApiConfigured, user?.id, listings]);

  // Cancel Booking (requires verified session & booking/listing ownership)
  const cancelBooking = async (bookingId) => {
    const verifiedUser = await verifyActiveSession();
    const targetBooking = bookings.find((b) => b.id === bookingId);
    if (!targetBooking) {
      throw new Error("Booking not found.");
    }

    const parentListing = listings.find((l) => l.id === targetBooking.listingId);
    const allowAdmin = Boolean(auth?.isApiConfigured && user?.role === "admin");
    if (!canUserCancelBooking(targetBooking, parentListing, verifiedUser, { allowAdmin })) {
      throw new Error("Unauthorized: You can only cancel your own active reservations.");
    }

    const prevBookings = bookings;
    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? { ...b, status: "cancelled" } : b))
    );

    if (auth?.isApiConfigured) {
      try {
        await apiClient.cancelBooking(bookingId);
        return;
      } catch (err) {
        setBookings(prevBookings);
        throw err;
      }
    }

    try {
      await atlasMaps.cancelBooking(bookingId);
    } catch {}
  };

  // Host Gate PIN / OTP Verification (updates booking to checked_in & marks Pay at Gate paid)
  const verifyBookingGatePin = async (bookingId, enteredPin) => {
    const verifiedUser = await verifyActiveSession();
    const cleanPin = sanitizeText(String(enteredPin || ""), { maxLength: 8 }).trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      throw new Error("Invalid Gate PIN");
    }

    const targetBooking = bookings.find((b) => b.id === bookingId);
    if (!targetBooking) {
      throw new Error("Booking not found.");
    }

    const parentListing = listings.find(
      (l) => String(l.id) === String(targetBooking.spotId ?? targetBooking.listingId ?? "")
    );
    const allowAdmin = Boolean(auth?.isApiConfigured && user?.role === "admin");
    if (!canUserCheckInBooking(targetBooking, parentListing, verifiedUser, { allowAdmin })) {
      throw new Error("Unauthorized: Only the space host can check in this booking.");
    }

    if (auth?.isApiConfigured) {
      const res = await apiClient.verifyGatePin(bookingId, cleanPin);
      if (res?.verified && res.booking) {
        const checkedBooking = {
          ...targetBooking,
          ...res.booking,
          status: "checked_in",
          paymentStatus: "paid",
          checkedInAt: res.booking.checkedInAt || new Date().toISOString(),
          gatePin: targetBooking.userId === verifiedUser.id ? targetBooking.gatePin : null,
          pinCode: targetBooking.userId === verifiedUser.id ? targetBooking.pinCode : null
        };
        setBookings((prev) =>
          prev.map((b) => (b.id === bookingId ? checkedBooking : b))
        );
        return checkedBooking;
      }
      throw new Error("Invalid Gate PIN");
    }

    // Local / non-UUID fallback verification
    const expectedPin = String(targetBooking.gatePin || targetBooking.pinCode || "").trim();
    if (!expectedPin || cleanPin !== expectedPin) {
      throw new Error("Invalid Gate PIN");
    }

    const checkedInAt = new Date().toISOString();
    const updatedBooking = {
      ...targetBooking,
      status: "checked_in",
      paymentStatus: "paid",
      checkedInAt
    };

    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updatedBooking : b)));
    return updatedBooking;
  };

  // Top Quick Check-In: validates a 4-digit PIN across all active incoming host bookings
  const verifyHostGatePinByCode = async (enteredPin) => {
    const verifiedUser = await verifyActiveSession();
    const cleanPin = sanitizeText(String(enteredPin || ""), { maxLength: 8 }).trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      throw new Error("No active booking matches that PIN");
    }

    if (auth?.isApiConfigured) {
      const listingMap = new Map(listings.map((l) => [String(l.id), l]));
      const res = await apiClient.verifyHostGatePinByCode(cleanPin, listingMap);
      if (res?.verified && res.booking) {
        const checkedBooking = {
          ...res.booking,
          status: "checked_in",
          paymentStatus: "paid",
          checkedInAt: res.booking.checkedInAt || new Date().toISOString()
        };
        setBookings((prev) => {
          const exists = prev.some((item) => item.id === checkedBooking.id);
          return exists
            ? prev.map((item) => (item.id === checkedBooking.id ? { ...item, ...checkedBooking } : item))
            : [checkedBooking, ...prev];
        });
        return checkedBooking;
      }
      throw new Error("No active booking matches that PIN");
    }

    const hostListingIds = new Set(
      listings
        .filter((l) => isAuthorizedListingOwner(l, verifiedUser))
        .map((l) => String(l.id))
    );

    const localMatch = bookings.find((b) => {
      const normStatus = String(b.status || "").trim().toLowerCase();
      if (normStatus === "checked_in" || normStatus === "cancelled") return false;
      const targetId = String(b.spotId ?? b.listingId ?? "");
      const belongsToHost =
        hostListingIds.has(targetId) ||
        b.hostId === verifiedUser.id ||
        b.ownerId === verifiedUser.id;
      if (!belongsToHost) return false;
      const candidatePin = String(b.gatePin || b.pinCode || "").trim();
      return Boolean(candidatePin && candidatePin === cleanPin);
    });

    if (localMatch) {
      return verifyBookingGatePin(localMatch.id, cleanPin);
    }

    throw new Error("No active booking matches that PIN");
  };

  // Send Chat Message (requires active session, sanitization & cooldown)
  const sendChatMessage = async (listingId, text) => {
    const verifiedUser = await verifyActiveSession();
    const cleanText = sanitizeText(text, { maxLength: 500, allowNewlines: true });
    if (!cleanText) return;

    enforceActionCooldown("send_chat", 800);

    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const targetListing = listings.find((l) => l.id === listingId);
    const senderRole = targetListing && isAuthorizedListingOwner(targetListing, verifiedUser) ? "owner" : "customer";

    const newMsg = {
      id: "msg-" + Date.now(),
      senderId: verifiedUser.id,
      sender: senderRole,
      senderName: sanitizeText(verifiedUser.name || "User", { maxLength: 80 }),
      text: cleanText,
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

    try {
      await atlasMaps.sendChatMessage(listingId, {
        sender: senderRole,
        senderName: newMsg.senderName,
        text: cleanText,
        timestamp: timeStr,
        date: "Today"
      });
    } catch {}
  };

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        authLoading,
        isAuthenticated: !!user,
        activeMode,
        setActiveMode,
        changeMode,
        switchModeWithTransition: changeMode,
        isTransitioning,
        transitionKey,
        triggerModeTransition,
        clearModeTransition,
        showAuthModal,
        setShowAuthModal,
        authInitialMode,
        setAuthInitialMode,
        authRedirectMode,
        setAuthRedirectMode,
        signup,
        login,
        loginWithGoogle,
        logout,
        listings,
        setListings,
        addListing,
        updateListing,
        deleteListing,
        bookings,
        createBooking,
        refreshBookings,
        cancelBooking,
        verifyBookingGatePin,
        verifyHostGatePinByCode,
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
        selectedLocation,
        setSelectedLocation,
        searchRadiusKm,
        setSearchRadiusKm: updateSearchRadiusKm,
        selectedCategoryFilter,
        setSelectedCategoryFilter,
        regionalListings,
        isSearchingLocation,
        selectSearchLocation,
        setNearbyDynamicSpots,
        officialListings,
        officialProvider,
        isLoadingOfficialSpots,
        loadNearbyOfficialParking,
        savedSpotIds,
        toggleSaveSpot
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
