import React, { useState, useMemo, useEffect } from "react";
import {
  Search,
  MapPin,
  Calendar,
  Clock,
  Car,
  Map as MapIcon,
  List as ListIcon,
  Zap,
  Shield,
  Layers,
  LocateFixed,
  Building2,
  Globe,
  MessageSquare,
  Loader2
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
    selectedCategoryFilter,
    setSelectedCategoryFilter,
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
  const selectedCategory = selectedCategoryFilter || "all";
  const setSelectedCategory = (nextCategory) => {
    if (setSelectedCategoryFilter) setSelectedCategoryFilter(nextCategory || "all");
  };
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
        <div className={`${compact ? "p-4" : "p-8"} text-center bg-white rounded-xl border border-slate-200`}>
          <Loader2 className="w-5 h-5 text-blue-700 mx-auto mb-2 animate-spin" strokeWidth={1.75} />
          <p className="text-sm font-semibold text-slate-900">
            Searching parking within {searchRadiusKm} km of {activeLocationLabel}...
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Checking verified hosts and nearby public parking lots.
          </p>
        </div>
      );
    }

    return (
      <div className={`${compact ? "p-4" : "p-8"} text-center bg-white rounded-xl border border-slate-200`}>
        {!compact && <Car className="w-8 h-8 text-slate-300 mx-auto mb-2" strokeWidth={1.75} />}
        <p className="text-sm font-semibold text-slate-900">
          No parking spots listed within {searchRadiusKm} km of {activeLocationLabel} yet.
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Expand your search radius or list a parking space in this area.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {Number(searchRadiusKm) < 25 && (
            <button
              type="button"
              onClick={() => setSearchRadiusKm(nextExpandRadius)}
              className="px-3.5 py-2 rounded-lg bg-white text-slate-700 border border-slate-300 text-xs font-medium hover:bg-slate-50 transition-colors duration-150 cursor-pointer"
            >
              Expand radius to {nextExpandRadius} km
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddListing && setShowAddListing(true)}
            className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition-colors duration-150 cursor-pointer"
          >
            + List a Spot Here
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {/* Top Filter and Search Bar */}
      <section className="bg-white border-b border-slate-200 py-4 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-3">
          {/* Row 1: Title & Source / View Switchers */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                Find and reserve verified parking across India
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Search real-time availability from local hosts and public parking lots.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              {/* Source Filter Segmented Control: All Spots | Hosts | Public Lots */}
              <div
                role="group"
                aria-label="Parking Source Filter"
                className="inline-flex h-9 items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 flex-shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setSpotSourceFilter("all")}
                  className={`h-7 px-3 rounded-md text-xs font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                    spotSourceFilter === "all"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>All Spots</span>
                  <span className="text-xs opacity-75 tabular-nums">
                    {communityCount + officialCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSpotSourceFilter("community")}
                  className={`h-7 px-3 rounded-md text-xs font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                    spotSourceFilter === "community"
                      ? "bg-blue-700 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                  <span>Hosts</span>
                  <span className="text-xs opacity-80 tabular-nums">
                    {communityCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSpotSourceFilter("official")}
                  className={`h-7 px-3 rounded-md text-xs font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                    spotSourceFilter === "official"
                      ? "bg-emerald-700 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                  <span>Public Lots</span>
                  {isLoadingOfficialSpots ? (
                    <Loader2 className="w-3 h-3 animate-spin opacity-75 flex-shrink-0" strokeWidth={2} aria-label="Loading public lots" />
                  ) : officialCount > 0 ? (
                    <span className="text-xs opacity-80 tabular-nums">
                      {officialCount}
                    </span>
                  ) : null}
                </button>
              </div>

              {/* View Mode Toggle */}
              <div
                role="group"
                aria-label="View Mode"
                className="inline-flex h-9 items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 flex-shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("split")}
                  className={`h-7 px-3 rounded-md text-xs font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                    viewMode === "split"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                  <span>Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("map")}
                  className={`h-7 px-3 rounded-md text-xs font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                    viewMode === "map"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                  <span>Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`h-7 px-3 rounded-md text-xs font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                    viewMode === "list"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ListIcon className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                  <span>List</span>
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Unified Search & Schedule Bar */}
          <div ref={searchBoxRef} className="relative">
            <form
              onSubmit={handleAtlasSearch}
              className="flex flex-col lg:flex-row lg:items-stretch rounded-xl border border-slate-200 bg-white shadow-sm divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden"
            >
              {/* Location Search Input + Quick Hub Select + Use GPS */}
              <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 lg:py-0 min-h-[44px]">
                <Search className="w-4 h-4 text-slate-400 flex-shrink-0" strokeWidth={1.75} />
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
                  placeholder="Search any Indian city, locality, station, or PIN..."
                  aria-label="Search any Indian city, locality, landmark, railway station, or PIN code"
                  className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <select
                    aria-label="City or Hub"
                    title="Select Indian City or Hub"
                    value={selectedLocality}
                    onChange={(e) => handleLocalitySelect(e.target.value)}
                    className="h-8 max-w-[115px] sm:max-w-[138px] pl-2 pr-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-700 transition-colors duration-150 truncate cursor-pointer"
                  >
                    {(userLocation || selectedLocality.includes("My Current Location")) && (
                      <option value={selectedLocality.includes("My Current Location") ? selectedLocality : "📍 My Current Location (GPS)"}>
                        My Current Location (GPS)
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

                  <button
                    type="button"
                    onClick={handleTriggerGeolocation}
                    disabled={isLocating}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 text-xs font-medium text-blue-700 hover:border-blue-300 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-60"
                    title="Use Current GPS Location"
                  >
                    <LocateFixed className={`w-3.5 h-3.5 ${isLocating ? "animate-spin" : ""}`} strokeWidth={1.75} />
                    <span>{isLocating ? "Locating..." : "Use GPS"}</span>
                  </button>
                </div>
              </div>

              {/* Date Picker */}
              <div className="flex items-center gap-2 px-3 py-2 lg:py-0 min-h-[44px] lg:w-[158px] flex-shrink-0">
                <Calendar className="w-4 h-4 text-slate-400 flex-shrink-0" strokeWidth={1.75} />
                <input
                  type="date"
                  aria-label="Parking Date"
                  value={selectedDate}
                  min={new Date().toISOString().split("T")[0]}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full min-w-0 bg-transparent text-xs font-medium text-slate-900 focus:outline-none cursor-pointer"
                />
              </div>

              {/* Start - End Time */}
              <div className="flex items-center gap-1.5 px-3 py-2 lg:py-0 min-h-[44px] lg:w-[230px] flex-shrink-0">
                <Clock className="w-4 h-4 text-slate-400 flex-shrink-0 mr-0.5" strokeWidth={1.75} />
                <input
                  type="time"
                  aria-label="Start Time"
                  value={selectedStartTime}
                  onChange={(e) => setSelectedStartTime(e.target.value)}
                  className="w-full min-w-0 bg-transparent text-xs font-medium text-slate-900 focus:outline-none cursor-pointer tabular-nums"
                />
                <span className="text-slate-400 text-xs flex-shrink-0">–</span>
                <input
                  type="time"
                  aria-label="End Time"
                  value={selectedEndTime}
                  onChange={(e) => setSelectedEndTime(e.target.value)}
                  className="w-full min-w-0 bg-transparent text-xs font-medium text-slate-900 focus:outline-none cursor-pointer tabular-nums"
                />
              </div>

              {/* Search Submit CTA */}
              <div className="p-1.5 lg:p-0 flex items-stretch flex-shrink-0">
                <button
                  type="submit"
                  disabled={isSearchingAtlas}
                  className="w-full lg:w-auto h-9 lg:h-auto px-5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg lg:rounded-none transition-colors duration-150 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Search className="w-4 h-4 flex-shrink-0" strokeWidth={1.75} />
                  <span>{isSearchingAtlas ? "Searching..." : "Search"}</span>
                </button>
              </div>
            </form>

            {/* Pan-India Autocomplete Suggestions Dropdown */}
            {showAtlasDropdown && (atlasResults.length > 0 || locationSearchError) && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden divide-y divide-slate-200 max-h-64 overflow-y-auto">
                <div className="px-3.5 py-1.5 bg-slate-50 text-[11px] font-medium text-slate-500 flex items-center justify-between">
                  <span>Location Suggestions</span>
                  <button
                    type="button"
                    onClick={() => setShowAtlasDropdown(false)}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {locationSearchError && atlasResults.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-600 font-medium">
                    {locationSearchError}
                  </div>
                ) : (
                  atlasResults.map((item) => (
                    <button
                      key={item.id || `${item.lat}-${item.lng}-${item.label}`}
                      type="button"
                      onClick={() => handleSelectAtlasResult(item)}
                      className="w-full px-4 py-2.5 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 transition-colors duration-150 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-blue-700 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 truncate">
                            {item.label}
                          </span>
                          {item.postcode && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium flex-shrink-0 tabular-nums">
                              PIN {item.postcode}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-500 block truncate">
                          {item.displayName}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Row 3: Organized Secondary Filters Toolbar */}
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Parking Type */}
              <select
                aria-label="Parking Type"
                title="Parking Type"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="h-9 w-[140px] px-2.5 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 transition-colors duration-150 truncate cursor-pointer"
              >
                <option value="all">All Parking Types</option>
                {PARKING_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} (from ₹{cat.baseHourlyPrice}/hr)
                  </option>
                ))}
              </select>

              {/* Vehicle Type */}
              <select
                aria-label="Vehicle Type"
                title="Vehicle Type"
                value={selectedVehicleType}
                onChange={(e) => setSelectedVehicleType(e.target.value)}
                className="h-9 w-[144px] px-2.5 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 transition-colors duration-150 truncate cursor-pointer"
              >
                {VEHICLE_TYPES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>

              {/* Amenity Filters */}
              <button
                type="button"
                onClick={() => setFilterCoveredOnly(!filterCoveredOnly)}
                aria-pressed={filterCoveredOnly}
                className={`h-9 px-2.5 rounded-md border text-xs font-medium inline-flex items-center whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  filterCoveredOnly
                    ? "bg-blue-50 border-blue-700 text-blue-800"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                Covered Canopy
              </button>

              <button
                type="button"
                onClick={() => setFilterEVOnly(!filterEVOnly)}
                aria-pressed={filterEVOnly}
                className={`h-9 inline-flex items-center gap-1.5 px-2.5 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  filterEVOnly
                    ? "bg-blue-50 border-blue-700 text-blue-800"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Zap className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                <span>EV Charging</span>
              </button>

              <button
                type="button"
                onClick={() => setFilterSecurityOnly(!filterSecurityOnly)}
                aria-pressed={filterSecurityOnly}
                className={`h-9 inline-flex items-center gap-1.5 px-2.5 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  filterSecurityOnly
                    ? "bg-blue-50 border-blue-700 text-blue-800"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Shield className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                <span>24/7 Security</span>
              </button>

              <button
                type="button"
                onClick={() => setFilterAvailableOnly(!filterAvailableOnly)}
                aria-pressed={filterAvailableOnly}
                className={`h-9 px-2.5 rounded-md border text-xs font-medium inline-flex items-center whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  filterAvailableOnly
                    ? "bg-emerald-50 border-emerald-700 text-emerald-800"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                Available Only
              </button>
            </div>

            {/* Radius & Max Rate Group */}
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              {/* Strict Radius Filter */}
              <div
                className="h-9 inline-flex items-center gap-1 bg-white border border-slate-300 rounded-md px-1.5 flex-shrink-0"
                role="group"
                aria-label="Search Radius in Kilometers"
              >
                <span className="text-[11px] font-medium text-slate-500 px-1 whitespace-nowrap">
                  Radius
                </span>
                {[2, 5, 10, 25].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSearchRadiusKm(r)}
                    className={`h-7 px-2 rounded text-xs font-medium transition-colors duration-150 cursor-pointer tabular-nums whitespace-nowrap ${
                      Number(searchRadiusKm) === r
                        ? "bg-slate-900 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {r} km
                  </button>
                ))}
                {![2, 5, 10, 25].includes(Number(searchRadiusKm)) && (
                  <span className="h-7 px-2 inline-flex items-center rounded text-xs font-medium bg-slate-900 text-white tabular-nums whitespace-nowrap">
                    {searchRadiusKm} km
                  </span>
                )}
              </div>

              {/* Max Rate Price Slider */}
              <div className="h-9 inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-md px-2.5 flex-shrink-0">
                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                  Max rate
                </span>
                <span className="font-semibold text-slate-900 text-xs tabular-nums whitespace-nowrap">
                  ₹{maxPrice}/hr
                </span>
                <input
                  type="range"
                  aria-label="Maximum hourly parking rate"
                  min="30"
                  max="200"
                  step="10"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-14 accent-blue-700 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Workspace Layout */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
        {/* View Mode Dispatcher */}
        {viewMode === "split" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Listings Sidebar Column (5 Cols) */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 flex flex-col max-h-[75vh] lg:h-[calc(100vh-260px)] lg:min-h-[520px] lg:max-h-none overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs font-medium text-slate-600 gap-2 bg-white flex-shrink-0">
                <span className="whitespace-nowrap">
                  Showing {filteredListings.length}{" "}
                  {spotSourceFilter === "official"
                    ? filteredListings.length === 1
                      ? "public parking lot"
                      : "public parking lots"
                    : spotSourceFilter === "community"
                    ? filteredListings.length === 1
                      ? "host parking space"
                      : "host parking spaces"
                    : filteredListings.length === 1
                    ? "parking spot"
                    : "parking spots"}{" "}
                  within {searchRadiusKm} km
                </span>
                <span className="text-slate-900 font-semibold truncate max-w-[200px]" title={activeLocationLabel}>
                  {activeLocationLabel}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto">
                {filteredListings.length === 0 ? (
                  <div className="p-4">
                    {renderEmptyState(false)}
                  </div>
                ) : (
                  filteredListings.map((listing) => (
                    <ParkingCard
                      key={listing.id}
                      flat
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
            </div>

            {/* Right: Map Column (7 Cols) */}
            <div className="lg:col-span-7 min-h-[500px] h-[500px] lg:h-[calc(100vh-260px)] lg:min-h-[520px] lg:sticky lg:top-20">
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
                onBookListing={(listing) => {
                  setSelectedListing(listing);
                  setBookingListing(listing);
                }}
                searchCoords={searchCoords}
                searchRadiusKm={searchRadiusKm}
                onRadiusChange={setSearchRadiusKm}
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
          <div className="relative h-[calc(100vh-260px)] min-h-[540px]">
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
              onBookListing={(listing) => {
                setSelectedListing(listing);
                setBookingListing(listing);
              }}
              searchCoords={searchCoords}
              searchRadiusKm={searchRadiusKm}
              onRadiusChange={setSearchRadiusKm}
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
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-2">
              <span>
                Showing {filteredListings.length} parking spaces within {searchRadiusKm} km
              </span>
              <span className="text-slate-900 font-semibold">{activeLocationLabel}</span>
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

      {/* Floating Assistant Trigger */}
      <button
        type="button"
        onClick={() => setShowAIAssistant(true)}
        className="fixed bottom-6 right-6 z-[45] px-3.5 py-2.5 bg-[#0F172A] hover:bg-slate-800 text-white border border-slate-700 rounded-lg transition-colors duration-150 flex items-center gap-2 text-xs font-medium cursor-pointer"
        aria-label="Ask PARKIT AI"
      >
        <MessageSquare className="w-4 h-4 text-slate-300" strokeWidth={1.75} />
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
