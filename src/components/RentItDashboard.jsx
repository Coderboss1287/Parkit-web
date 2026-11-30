import React, { useState, useMemo, useEffect } from "react";
import {
  Search,
  MapPin,
  Calendar,
  Clock,
  Car,
  Filter,
  SlidersHorizontal,
  Map as MapIcon,
  List as ListIcon,
  Sparkles,
  Zap,
  Shield,
  Layers,
  ChevronDown,
  Navigation,
  Bot,
  LocateFixed,
  Building2,
  Globe
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { PARKING_CATEGORIES, MAJOR_INDIAN_HUBS, VEHICLE_TYPES } from "../data/categories";
import {
  calculateHaversineDistanceKm
} from "../utils/spatialSearch";
import { searchIndiaLocations, AUTOCOMPLETE_DEBOUNCE_MS } from "../services/indiaGeocodingService";
import { sanitizeText, isValidCoordinate, enforceActionCooldown } from "../utils/security";
import InteractiveMap from "./InteractiveMap";
import ParkingCard from "./ParkingCard";
import ParkingDetailsModal from "./ParkingDetailsModal";
import BookingModal from "./BookingModal";
import ChatModal from "./ChatModal";
import CallModal from "./CallModal";
import atlasMaps from "../services/atlasMapsClient";

export default function RentItDashboard() {
  const {
    listings,
    selectedLocation,
    searchRadiusKm,
    setSearchRadiusKm,
    regionalListings,
    isSearchingLocation,
    selectSearchLocation,
    setShowAddListing,
    selectedListing,
    setSelectedListing,
    bookingListing,
    setBookingListing,
    chatListing,
    setChatListing,
    callListing,
    setCallListing,
    setShowAIAssistant,
    userLocation,
    setUserLocation,
    officialListings,
    officialProvider,
    isLoadingOfficialSpots,
    loadNearbyOfficialParking,
    savedSpotIds,
    toggleSaveSpot
  } = useApp();

  // Search & Filter State (Pan-India strict location isolation via AppContext.selectedLocation)
  const searchCoords = selectedLocation;
  const [selectedLocality, setSelectedLocality] = useState(
    selectedLocation?.label || "Mumbai, Maharashtra"
  );
  const [isLocating, setIsLocating] = useState(false);
  const [spotSourceFilter, setSpotSourceFilter] = useState("all"); // 'all' | 'community' | 'official'
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedVehicleType, setSelectedVehicleType] = useState("four_wheeler");
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [selectedStartTime, setSelectedStartTime] = useState("10:00");
  const [selectedEndTime, setSelectedEndTime] = useState("13:00");
  const [maxPrice, setMaxPrice] = useState(150);
  const [filterCoveredOnly, setFilterCoveredOnly] = useState(false);
  const [filterEVOnly, setFilterEVOnly] = useState(false);
  const [filterSecurityOnly, setFilterSecurityOnly] = useState(false);
  const [filterAvailableOnly, setFilterAvailableOnly] = useState(true);

  // View state: 'split' | 'map' | 'list'
  const [viewMode, setViewMode] = useState("split");
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  // Pan-India Geocoder & Active In-App Route State
  const [atlasSearchQuery, setAtlasSearchQuery] = useState("");
  const [atlasResults, setAtlasResults] = useState([]);
  const [isSearchingAtlas, setIsSearchingAtlas] = useState(false);
  const [showAtlasDropdown, setShowAtlasDropdown] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState("");
  const [activeRoute, setActiveRoute] = useState(null);

  const searchBoxRef = React.useRef(null);
  const suppressNextAutocompleteRef = React.useRef(false);
  const hasBootstrappedLocationRef = React.useRef(false);
  const userPickedLocationRef = React.useRef(false);

  // Sync displayed label whenever AppContext.selectedLocation changes
  useEffect(() => {
    if (selectedLocation?.label) {
      setSelectedLocality(selectedLocation.label);
    }
  }, [selectedLocation?.label, selectedLocation?.lat, selectedLocation?.lng, selectedLocation?.searchSeq]);

  // Close autocomplete dropdown on outside click or Escape key
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target)) {
        setShowAtlasDropdown(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setShowAtlasDropdown(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Core handler: updates AppContext.selectedLocation, clears stale pins/routes, and fetches strictly isolated regional spots
  const applyCoordinates = React.useCallback(
    async (coords, localityLabel = "📍 My Current Location (GPS)", isLiveGps = false) => {
      if (!isValidCoordinate(coords?.lat, coords?.lng)) return;
      const cleanLabel = sanitizeText(localityLabel, { maxLength: 160 }) || "Selected Location";

      userPickedLocationRef.current = true;
      setLocationSearchError("");
      setSelectedListing(null);
      setIsDetailsOpen(false);
      setActiveRoute(null);
      setSelectedLocality(cleanLabel);

      if (isLiveGps) {
        setUserLocation({ lat: Number(coords.lat), lng: Number(coords.lng) });
      }

      if (selectSearchLocation) {
        await selectSearchLocation(
          {
            lat: Number(coords.lat),
            lng: Number(coords.lng),
            label: cleanLabel,
            isLiveLocation: Boolean(isLiveGps)
          },
          searchRadiusKm
        );
      }
    },
    [searchRadiusKm, selectSearchLocation, setSelectedListing, setUserLocation]
  );

  // Initial regional fetch + optional non-intrusive GPS detection ONLY if user has not already selected a city/hub
  useEffect(() => {
    if (hasBootstrappedLocationRef.current) return;
    hasBootstrappedLocationRef.current = true;

    const alreadySelectedFromLanding = Boolean(selectedLocation?.searchSeq && selectedLocation.searchSeq > 0);
    if (!alreadySelectedFromLanding && selectSearchLocation && isValidCoordinate(selectedLocation?.lat, selectedLocation?.lng)) {
      selectSearchLocation(selectedLocation, searchRadiusKm);
    }

    if (alreadySelectedFromLanding || !navigator.geolocation) return;

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        if (userPickedLocationRef.current) return;
        const { latitude, longitude } = pos.coords;
        applyCoordinates({ lat: latitude, lng: longitude }, "📍 My Current Location (GPS)", true);
      },
      () => {
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  // Triggered when user clicks "My Location" / "Use Current Location" button
  const handleTriggerGeolocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser.");
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;
        applyCoordinates({ lat: latitude, lng: longitude }, "📍 My Current Location (GPS)", true);
      },
      () => {
        setIsLocating(false);
        alert("Location access was denied or unavailable. You can search or pick an Indian city/hub from the dropdown.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Debounced fetch of free OSM official parking when user pans the map manually
  const mapPanTimerRef = React.useRef(null);
  const handleMapViewportChange = React.useCallback(
    (center) => {
      if (!loadNearbyOfficialParking || !isValidCoordinate(center?.lat, center?.lng)) return;
      if (mapPanTimerRef.current) clearTimeout(mapPanTimerRef.current);
      const radiusMeters = Math.min(Math.max((Number(searchRadiusKm) || 5) * 1000, 1000), 25000);
      mapPanTimerRef.current = setTimeout(() => {
        loadNearbyOfficialParking({ lat: center.lat, lng: center.lng }, radiusMeters);
      }, 600);
    },
    [loadNearbyOfficialParking, searchRadiusKm]
  );

  useEffect(() => {
    return () => {
      if (mapPanTimerRef.current) clearTimeout(mapPanTimerRef.current);
    };
  }, []);

  // Two-way sync: scroll card into view in sidebar when selectedListing changes
  useEffect(() => {
    if (selectedListing) {
      const cardEl = document.getElementById(`parking-card-${selectedListing.id}`);
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [selectedListing]);

  // Handle Pan-India Hub Dropdown Selection
  const handleLocalitySelect = (localityName) => {
    setSelectedLocality(localityName);
    if (localityName.includes("My Current Location")) {
      if (userLocation && isValidCoordinate(userLocation.lat, userLocation.lng)) {
        applyCoordinates(userLocation, "📍 My Current Location (GPS)", true);
      } else {
        handleTriggerGeolocation();
      }
      return;
    }
    const loc = MAJOR_INDIAN_HUBS.find(
      (l) =>
        l.name === localityName ||
        `${l.city}, ${l.state}` === localityName ||
        l.city === localityName
    );
    if (loc) {
      applyCoordinates({ lat: loc.lat, lng: loc.lng }, loc.name, false);
    }
  };

  // Strict Geographic Isolation: filter community & official parking strictly within searchRadiusKm of searchCoords
  const { filteredListings, communityCount, officialCount } = useMemo(() => {
    const centerLat = Number(searchCoords?.lat);
    const centerLng = Number(searchCoords?.lng);
    const activeRadiusKm = Number(searchRadiusKm) || 5;

    if (!isValidCoordinate(centerLat, centerLng)) {
      return { filteredListings: [], communityCount: 0, officialCount: 0 };
    }

    const communitySource = Array.isArray(regionalListings) ? regionalListings : (listings || []);
    const communityFiltered = communitySource
      .filter((l) => {
        if (!isValidCoordinate(l?.lat, l?.lng)) return false;
        if (selectedCategory !== "all" && l.category !== selectedCategory) return false;
        if (!Array.isArray(l.vehicleTypes) || !l.vehicleTypes.includes(selectedVehicleType)) return false;
        if (l.hourlyPrice > maxPrice) return false;
        if (filterCoveredOnly && !l.isCovered) return false;
        if (filterEVOnly && !l.hasEVCharging) return false;
        if (filterSecurityOnly && !l.hasSecurity) return false;
        if (filterAvailableOnly && !l.isAvailable) return false;
        return true;
      })
      .map((l) => {
        const distKm = calculateHaversineDistanceKm(centerLat, centerLng, Number(l.lat), Number(l.lng));
        if (!Number.isFinite(distKm) || distKm > activeRadiusKm) return null;
        return {
          ...l,
          isVerifiedOfficial: false,
          source: l.source || "community_host",
          distanceKm: distKm,
          distanceMeters: Math.round(distKm * 1000)
        };
      })
      .filter(Boolean);

    const officialFiltered = (officialListings || [])
      .filter((l) => {
        if (!isValidCoordinate(l?.lat, l?.lng)) return false;
        if (filterCoveredOnly && !l.isCovered) return false;
        if (filterEVOnly && !l.hasEVCharging) return false;
        if (filterAvailableOnly && l.isAvailable === false) return false;
        return true;
      })
      .map((l) => {
        const distKm = calculateHaversineDistanceKm(centerLat, centerLng, Number(l.lat), Number(l.lng));
        if (!Number.isFinite(distKm) || distKm > activeRadiusKm) return null;
        return {
          ...l,
          distanceKm: distKm,
          distanceMeters: Math.round(distKm * 1000)
        };
      })
      .filter(Boolean);

    let combined = [];
    if (spotSourceFilter === "community") {
      combined = communityFiltered;
    } else if (spotSourceFilter === "official") {
      combined = officialFiltered;
    } else {
      combined = [...communityFiltered, ...officialFiltered];
    }

    combined.sort((a, b) => a.distanceKm - b.distanceKm);

    return {
      filteredListings: combined,
      communityCount: communityFiltered.length,
      officialCount: officialFiltered.length
    };
  }, [
    regionalListings,
    listings,
    officialListings,
    spotSourceFilter,
    selectedCategory,
    selectedVehicleType,
    maxPrice,
    filterCoveredOnly,
    filterEVOnly,
    filterSecurityOnly,
    filterAvailableOnly,
    searchCoords,
    searchRadiusKm
  ]);

  // Clear selectedListing if it falls outside filteredListings (e.g., when shrinking radius or switching cities)
  useEffect(() => {
    if (selectedListing && !filteredListings.some((item) => item.id === selectedListing.id)) {
      setSelectedListing(null);
      setIsDetailsOpen(false);
    }
  }, [filteredListings, selectedListing, setSelectedListing]);

  // 350ms Debounced Pan-India Autocomplete (Nominatim primary + Photon India fallback)
  useEffect(() => {
    if (suppressNextAutocompleteRef.current) {
      suppressNextAutocompleteRef.current = false;
      return;
    }

    const cleanedQuery = sanitizeText(atlasSearchQuery, { maxLength: 160 });
    if (cleanedQuery.length < 2) {
      setAtlasResults([]);
      setShowAtlasDropdown(false);
      setLocationSearchError("");
      setIsSearchingAtlas(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingAtlas(true);
      setLocationSearchError("");
      try {
        const results = await searchIndiaLocations(cleanedQuery, {
          signal: controller.signal,
          limit: 6
        });
        if (!controller.signal.aborted) {
          setAtlasResults(results);
          setShowAtlasDropdown(true);
          if (results.length === 0) {
            setLocationSearchError(`No Indian city, locality, or PIN found for "${cleanedQuery}".`);
          }
        }
      } catch (err) {
        if (err?.name !== "AbortError" && !controller.signal.aborted) {
          setAtlasResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingAtlas(false);
        }
      }
    }, AUTOCOMPLETE_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [atlasSearchQuery]);

  // Pan-India Geocoder Form Submit Handler
  const handleAtlasSearch = async (e) => {
    if (e) e.preventDefault();
    const cleanedQuery = sanitizeText(atlasSearchQuery, { maxLength: 160 });
    if (!cleanedQuery) return;
    try {
      enforceActionCooldown("india_geocode_search", 400);
    } catch {
      return;
    }

    setIsSearchingAtlas(true);
    setLocationSearchError("");
    try {
      const results = await searchIndiaLocations(cleanedQuery, { limit: 6 });
      setAtlasResults(results);
      if (results.length > 0) {
        const top = results[0];
        suppressNextAutocompleteRef.current = true;
        setAtlasSearchQuery(top.label || top.displayName);
        setShowAtlasDropdown(false);
        await applyCoordinates({ lat: top.lat, lng: top.lng }, top.label || top.displayName, false);
      } else {
        setShowAtlasDropdown(true);
        setLocationSearchError(`No Indian city, locality, or PIN found for "${cleanedQuery}".`);
      }
    } catch {
      setLocationSearchError("Unable to search locations right now. Try picking a hub from the dropdown.");
    } finally {
      setIsSearchingAtlas(false);
    }
  };

  const handleSelectAtlasResult = async (res) => {
    if (!res) return;
    const label = res.label || res.displayName;
    suppressNextAutocompleteRef.current = true;
    setAtlasSearchQuery(label);
    setShowAtlasDropdown(false);
    setLocationSearchError("");
    await applyCoordinates({ lat: res.lat, lng: res.lng }, label, false);
  };

  // In-App ATLAS Route Calculation
  const handleGetDirections = async (listing) => {
    setSelectedListing(listing);
    setViewMode("split"); // Switch to split so map is visible
    const origin = userLocation || searchCoords || { lat: 19.0760, lng: 72.8777 };
    if (
      !isValidCoordinate(origin?.lat, origin?.lng) ||
      !isValidCoordinate(listing?.lat, listing?.lng)
    ) {
      return;
    }

    try {
      const res = await atlasMaps.calculateRoute(
        origin.lat,
        origin.lng,
        listing.lat,
        listing.lng,
        "driving"
      );
      setActiveRoute({
        ...res,
        destinationTitle: listing.title,
        destinationAddress: listing.address,
        targetListing: listing
      });
    } catch {
      // Fallback: open external map safely without opener leak
      const safeLat = encodeURIComponent(String(Number(listing.lat)));
      const safeLng = encodeURIComponent(String(Number(listing.lng)));
      const url = `https://www.google.com/maps/dir/?api=1&destination=${safeLat},${safeLng}`;
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const activeLocationLabel = sanitizeText(selectedLocation?.label || selectedLocality, { maxLength: 160 }) || "this location";
  const nextExpandRadius = Number(searchRadiusKm) < 15 ? 15 : 25;
  const isBusySearching = Boolean(isSearchingLocation || isLoadingOfficialSpots);

  const renderEmptyState = (compact = false) => {
    if (isBusySearching) {
      return (
        <div className={`${compact ? "p-4" : "p-8"} text-center bg-white rounded-3xl border border-slate-200 shadow-sm`}>
          <Sparkles className="w-7 h-7 text-parkit-royal mx-auto mb-2 animate-pulse" />
          <p className="text-sm font-bold text-slate-800">
            Scanning parking within {searchRadiusKm} km of {activeLocationLabel}...
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Querying verified community hosts & nearby official parking lots.
          </p>
        </div>
      );
    }

    return (
      <div className={`${compact ? "p-4 shadow-xl" : "p-8"} text-center bg-white rounded-3xl border border-slate-200`}>
        {!compact && <Car className="w-10 h-10 text-slate-300 mx-auto mb-2" />}
        <p className="text-sm font-extrabold text-slate-800">
          No parking spots listed within {searchRadiusKm} km of {activeLocationLabel} yet — be the first to list a spot here!
        </p>
        <p className="text-xs text-slate-500 mt-1">
          All distant spots outside your {searchRadiusKm} km search radius are hidden to keep results strictly local.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {Number(searchRadiusKm) < 25 && (
            <button
              type="button"
              onClick={() => setSearchRadiusKm(nextExpandRadius)}
              className="px-4 py-2 rounded-xl bg-blue-50 text-parkit-royal border border-blue-200 text-xs font-extrabold hover:bg-blue-100 transition cursor-pointer"
            >
              Expand Radius to {nextExpandRadius} km
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddListing && setShowAddListing(true)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-parkit-royal to-parkit-sky text-white text-xs font-extrabold shadow-sm hover:opacity-95 transition cursor-pointer"
          >
            + List a Spot Here
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F7FAFC] pb-16">
      {/* Top Filter and Search Bar */}
      <section className="bg-white border-b border-slate-200/90 py-5 px-4 sm:px-6 lg:px-8 shadow-sm">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-parkit-royal text-xs font-bold uppercase tracking-wider mb-1 border border-blue-200">
                <Car className="w-3 h-3 text-parkit-sky" />
                <span>Customer Workspace • RENT IT</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-parkit-dark tracking-tight">
                Discover Community & Official Parking Across India
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Compare peer-to-peer community hosts with free nearby OpenStreetMap official parking lots.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
              {/* Source Filter Pills: All Spots | Community Hosts | Official Parking */}
              <div
                role="group"
                aria-label="Parking Source Filter"
                className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200"
              >
                <button
                  type="button"
                  onClick={() => setSpotSourceFilter("all")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    spotSourceFilter === "all"
                      ? "bg-white text-parkit-royal shadow-sm"
                      : "text-slate-600 hover:text-parkit-dark"
                  }`}
                >
                  <span>All Spots</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200/80 text-slate-700 font-extrabold">
                    {communityCount + officialCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSpotSourceFilter("community")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    spotSourceFilter === "community"
                      ? "bg-parkit-royal text-white shadow-sm"
                      : "text-slate-600 hover:text-parkit-dark"
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Community Hosts</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                      spotSourceFilter === "community"
                        ? "bg-white/20 text-white"
                        : "bg-blue-100 text-parkit-royal"
                    }`}
                  >
                    {communityCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSpotSourceFilter("official")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    spotSourceFilter === "official"
                      ? "bg-gradient-to-r from-indigo-600 to-emerald-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-parkit-dark"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Official Parking</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                      spotSourceFilter === "official"
                        ? "bg-white/20 text-white"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {isLoadingOfficialSpots ? "..." : officialCount}
                  </span>
                </button>
              </div>

              {/* View Mode Toggle */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200">
              <button
                onClick={() => setViewMode("split")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  viewMode === "split"
                    ? "bg-white text-parkit-royal shadow-sm"
                    : "text-slate-600 hover:text-parkit-dark"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Split View</span>
              </button>
              <button
                onClick={() => setViewMode("map")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  viewMode === "map"
                    ? "bg-white text-parkit-royal shadow-sm"
                    : "text-slate-600 hover:text-parkit-dark"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Map View</span>
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  viewMode === "list"
                    ? "bg-white text-parkit-royal shadow-sm"
                    : "text-slate-600 hover:text-parkit-dark"
                }`}
              >
                <ListIcon className="w-3.5 h-3.5" />
                <span>List View</span>
              </button>
            </div>
            </div>
          </div>

          {/* Pan-India Live Geocoding Search Bar */}
          <div ref={searchBoxRef} className="relative pt-1">
            <form onSubmit={handleAtlasSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={160}
                  value={atlasSearchQuery}
                  onChange={(e) => {
                    setAtlasSearchQuery(e.target.value);
                    setLocationSearchError("");
                  }}
                  onFocus={() => {
                    if (atlasResults.length > 0 || locationSearchError) {
                      setShowAtlasDropdown(true);
                    }
                  }}
                  placeholder="Search any Indian city, locality, landmark, station, or 6-digit PIN (e.g. Panvel, Pune, Koramangala, 410206)..."
                  aria-label="Search any Indian city, locality, landmark, railway station, or PIN code"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white shadow-inner transition"
                />
              </div>
              <button
                type="submit"
                disabled={isSearchingAtlas}
                className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-parkit-royal to-parkit-sky text-white text-xs font-extrabold shadow-md hover:opacity-95 transition flex items-center gap-1.5 flex-shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5 text-cyan-200" />
                <span>{isSearchingAtlas ? "Searching..." : "Search India"}</span>
              </button>
            </form>

            {/* Pan-India Autocomplete Suggestions Dropdown */}
            {showAtlasDropdown && (atlasResults.length > 0 || locationSearchError) && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100 max-h-64 overflow-y-auto">
                <div className="px-3.5 py-1.5 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                  <span>Pan-India Location Suggestions</span>
                  <button
                    type="button"
                    onClick={() => setShowAtlasDropdown(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {locationSearchError && atlasResults.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-600 font-semibold">
                    {locationSearchError}
                  </div>
                ) : (
                  atlasResults.map((item) => (
                    <button
                      key={item.id || `${item.lat}-${item.lng}-${item.label}`}
                      type="button"
                      onClick={() => handleSelectAtlasResult(item)}
                      className="w-full px-4 py-2.5 text-left text-xs hover:bg-blue-50/80 flex items-start gap-2.5 transition cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-parkit-royal flex-shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-slate-900 truncate">
                            {item.label}
                          </span>
                          {item.postcode && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-slate-100 text-slate-600 font-bold flex-shrink-0">
                              PIN {item.postcode}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 block truncate">
                          {item.displayName}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Primary Filter Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2">
            {/* Location selector */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-extrabold uppercase text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-parkit-royal" />
                  Indian City / Hub
                </label>
                <button
                  type="button"
                  onClick={handleTriggerGeolocation}
                  disabled={isLocating}
                  className="text-[10px] font-extrabold text-parkit-royal hover:text-blue-700 flex items-center gap-1 transition cursor-pointer"
                  title="Use Current GPS Location"
                >
                  <LocateFixed className={`w-3 h-3 text-parkit-sky ${isLocating ? "animate-spin" : ""}`} />
                  <span>{isLocating ? "Locating..." : "Use Current Location"}</span>
                </button>
              </div>
              <select
                value={selectedLocality}
                onChange={(e) => handleLocalitySelect(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white transition"
              >
                {(userLocation || selectedLocality.includes("My Current Location")) && (
                  <option value={selectedLocality.includes("My Current Location") ? selectedLocality : "📍 My Current Location (GPS)"}>
                    📍 My Current Location (GPS)
                  </option>
                )}
                {!selectedLocality.includes("My Current Location") &&
                  !MAJOR_INDIAN_HUBS.some((loc) => loc.name === selectedLocality) && (
                    <option value={selectedLocality}>{selectedLocality}</option>
                  )}
                {MAJOR_INDIAN_HUBS.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Category dropdown */}
            <div>
              <label className="block text-[11px] font-extrabold uppercase text-slate-500 mb-1">
                SELECT PARKING TYPE
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white transition"
              >
                <option value="all">All 8 Parking Types</option>
                {PARKING_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} (from ₹{cat.baseHourlyPrice}/hr)
                  </option>
                ))}
              </select>
            </div>

            {/* Vehicle Type */}
            <div>
              <label className="block text-[11px] font-extrabold uppercase text-slate-500 mb-1">
                Vehicle Type
              </label>
              <select
                value={selectedVehicleType}
                onChange={(e) => setSelectedVehicleType(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white transition"
              >
                {VEHICLE_TYPES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Date */}
            <div>
              <label className="block text-[11px] font-extrabold uppercase text-slate-500 mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-parkit-royal" />
                Date
              </label>
              <input
                type="date"
                value={selectedDate}
                min={new Date().toISOString().split("T")[0]}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>

            {/* Time Window */}
            <div>
              <label className="block text-[11px] font-extrabold uppercase text-slate-500 mb-1 flex items-center gap-1">
                <Clock className="w-3 h-3 text-parkit-royal" />
                Start – End Time
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={selectedStartTime}
                  onChange={(e) => setSelectedStartTime(e.target.value)}
                  className="w-1/2 px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                />
                <span className="text-slate-400 text-xs">-</span>
                <input
                  type="time"
                  value={selectedEndTime}
                  onChange={(e) => setSelectedEndTime(e.target.value)}
                  className="w-1/2 px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Secondary Facility Pills and Max Price Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Filters:
              </span>

              <button
                onClick={() => setFilterCoveredOnly(!filterCoveredOnly)}
                className={`px-3 py-1 rounded-xl text-xs font-bold border transition ${
                  filterCoveredOnly
                    ? "bg-blue-50 border-parkit-sky text-parkit-royal"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                Covered Canopy
              </button>

              <button
                onClick={() => setFilterEVOnly(!filterEVOnly)}
                className={`px-3 py-1 rounded-xl text-xs font-bold border transition flex items-center gap-1 ${
                  filterEVOnly
                    ? "bg-purple-50 border-purple-400 text-purple-700"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Zap className="w-3 h-3 text-purple-600" />
                EV Charging
              </button>

              <button
                onClick={() => setFilterSecurityOnly(!filterSecurityOnly)}
                className={`px-3 py-1 rounded-xl text-xs font-bold border transition flex items-center gap-1 ${
                  filterSecurityOnly
                    ? "bg-emerald-50 border-emerald-400 text-emerald-700"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Shield className="w-3 h-3 text-emerald-600" />
                24/7 Security
              </button>

              <button
                onClick={() => setFilterAvailableOnly(!filterAvailableOnly)}
                className={`px-3 py-1 rounded-xl text-xs font-bold border transition ${
                  filterAvailableOnly
                    ? "bg-emerald-50 border-emerald-400 text-emerald-700"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                Available Only
              </button>
            </div>

            {/* Radius Selector + Max Budget Slider */}
            <div className="flex flex-wrap items-center gap-4">
              {/* Strict Radius Filter */}
              <div className="flex items-center gap-1.5" role="group" aria-label="Search Radius in Kilometers">
                <span className="text-[11px] font-bold text-slate-500">Radius:</span>
                {[2, 5, 10, 25].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSearchRadiusKm(r)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                      Number(searchRadiusKm) === r
                        ? "bg-parkit-royal text-white border-parkit-royal shadow-sm"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {r} km
                  </button>
                ))}
                {![2, 5, 10, 25].includes(Number(searchRadiusKm)) && (
                  <span className="px-2.5 py-1 rounded-xl text-[11px] font-extrabold bg-parkit-royal text-white border border-parkit-royal shadow-sm">
                    {searchRadiusKm} km
                  </span>
                )}
              </div>

              {/* Price Slider */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">Max Budget:</span>
                <span className="font-extrabold text-parkit-royal text-xs">₹{maxPrice}/hr</span>
                <input
                  type="range"
                  min="30"
                  max="200"
                  step="10"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-24 accent-parkit-royal cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Workspace Layout */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
        {/* View Mode Dispatcher */}
        {viewMode === "split" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Listings Cards Column (5 Cols) */}
            <div className="lg:col-span-5 space-y-4 max-h-[800px] overflow-y-auto pr-1">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 gap-2">
                <span>
                  Showing {filteredListings.length}{" "}
                  {spotSourceFilter === "official"
                    ? "official parking lots"
                    : spotSourceFilter === "community"
                    ? "community host spaces"
                    : "parking spots"}{" "}
                  within {searchRadiusKm} km
                </span>
                <span className="text-parkit-royal truncate max-w-[190px]" title={activeLocationLabel}>
                  {officialProvider && spotSourceFilter !== "community"
                    ? `${officialProvider} • ${activeLocationLabel}`
                    : `Nearest • ${activeLocationLabel}`}
                </span>
              </div>

              {filteredListings.length === 0 ? (
                renderEmptyState(false)
              ) : (
                filteredListings.map((listing) => (
                  <ParkingCard
                    key={listing.id}
                    listing={listing}
                    distanceMeters={listing.distanceMeters}
                    isSelected={selectedListing?.id === listing.id}
                    isSaved={Array.isArray(savedSpotIds) && savedSpotIds.includes(listing.id)}
                    onToggleSave={() => toggleSaveSpot(listing.id)}
                    onSelect={() => {
                      setSelectedListing(listing);
                    }}
                    onOpenDetails={() => {
                      setSelectedListing(listing);
                      setIsDetailsOpen(true);
                    }}
                    onChat={() => setChatListing(listing)}
                    onCall={() => setCallListing(listing)}
                  />
                ))
              )}
            </div>

            {/* Right: Map Column (7 Cols) */}
            <div className="lg:col-span-7 sticky top-28 h-[750px]">
              <InteractiveMap
                listings={filteredListings}
                selectedListing={selectedListing}
                onSelectListing={(listing) => {
                  setSelectedListing(listing);
                }}
                onOpenDetails={(listing) => {
                  setSelectedListing(listing);
                  setIsDetailsOpen(true);
                }}
                searchCoords={searchCoords}
                onCoordsChange={(coords) => applyCoordinates(coords, coords.locality || "Selected Location", coords.isLiveLocation)}
                onMapViewportChange={handleMapViewportChange}
                userLocation={userLocation}
                onLocateUser={handleTriggerGeolocation}
                onGetDirections={handleGetDirections}
                savedSpotIds={savedSpotIds}
                onToggleSave={toggleSaveSpot}
                activeRoute={activeRoute}
                onClearRoute={() => setActiveRoute(null)}
              />
            </div>
          </div>
        )}

        {viewMode === "map" && (
          <div className="relative h-[780px]">
            <InteractiveMap
              listings={filteredListings}
              selectedListing={selectedListing}
              onSelectListing={(listing) => {
                setSelectedListing(listing);
              }}
              onOpenDetails={(listing) => {
                setSelectedListing(listing);
                setIsDetailsOpen(true);
              }}
              searchCoords={searchCoords}
              onCoordsChange={(coords) => applyCoordinates(coords, coords.locality || "Selected Location", coords.isLiveLocation)}
              onMapViewportChange={handleMapViewportChange}
              userLocation={userLocation}
              onLocateUser={handleTriggerGeolocation}
              onGetDirections={handleGetDirections}
              savedSpotIds={savedSpotIds}
              onToggleSave={toggleSaveSpot}
              activeRoute={activeRoute}
              onClearRoute={() => setActiveRoute(null)}
            />
            {filteredListings.length === 0 && (
              <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-lg">
                {renderEmptyState(true)}
              </div>
            )}
          </div>
        )}

        {viewMode === "list" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-2">
              <span>
                Showing {filteredListings.length} parking spaces within {searchRadiusKm} km
              </span>
              <span className="text-parkit-royal">Nearest to {activeLocationLabel}</span>
            </div>

            {filteredListings.length === 0 ? (
              renderEmptyState(false)
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredListings.map((listing) => (
                  <ParkingCard
                    key={listing.id}
                    listing={listing}
                    distanceMeters={listing.distanceMeters}
                    isSelected={selectedListing?.id === listing.id}
                    isSaved={Array.isArray(savedSpotIds) && savedSpotIds.includes(listing.id)}
                    onToggleSave={() => toggleSaveSpot(listing.id)}
                    onSelect={() => {
                      setSelectedListing(listing);
                    }}
                    onOpenDetails={() => {
                      setSelectedListing(listing);
                      setIsDetailsOpen(true);
                    }}
                    onChat={() => setChatListing(listing)}
                    onCall={() => setCallListing(listing)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Floating AI Helper Pill */}
      <button
        type="button"
        onClick={() => setShowAIAssistant(true)}
        className="fixed bottom-6 right-6 z-[45] px-4 py-3 bg-gradient-to-r from-parkit-royal to-parkit-sky text-white rounded-full shadow-2xl hover:scale-105 active:scale-95 transition flex items-center gap-2 font-bold text-xs shadow-glow-royal cursor-pointer"
        aria-label="Ask PARKIT AI"
      >
        <Bot className="w-4 h-4 text-cyan-200 animate-bounce" />
        <span>Ask PARKIT AI</span>
      </button>

      {/* Modals */}
      <ParkingDetailsModal
        isOpen={isDetailsOpen && !!selectedListing}
        listing={selectedListing}
        isSaved={Array.isArray(savedSpotIds) && !!selectedListing && savedSpotIds.includes(selectedListing.id)}
        onToggleSave={(l) => toggleSaveSpot(l.id)}
        onClose={() => setIsDetailsOpen(false)}
        onChat={(l) => setChatListing(l)}
        onCall={(l) => setCallListing(l)}
        onBook={(l) => setBookingListing(l)}
        onGetDirections={(l) => {
          setIsDetailsOpen(false);
          handleGetDirections(l);
        }}
      />

      <BookingModal
        isOpen={!!bookingListing}
        listing={bookingListing}
        onClose={() => setBookingListing(null)}
      />

      <ChatModal
        isOpen={!!chatListing}
        listing={chatListing}
        onClose={() => setChatListing(null)}
      />

      <CallModal
        isOpen={!!callListing}
        listing={callListing}
        onClose={() => setCallListing(null)}
      />
    </div>
  );
}
