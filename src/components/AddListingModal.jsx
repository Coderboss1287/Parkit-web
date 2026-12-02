import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import L from "leaflet";
import {
  X,
  Building2,
  MapPin,
  CheckCircle,
  LocateFixed,
  Search,
  AlertTriangle,
  Crosshair,
  Loader2,
  Navigation
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  PARKING_CATEGORIES,
  MAJOR_INDIAN_HUBS
} from "../data/categories";
import { calculateSuggestedPrice } from "../utils/pricingEngine";
import { getGlobalSpatialIndex } from "../utils/spatialSearch";
import atlasMaps, { ATLAS_MAP_STYLES } from "../services/atlasMapsClient";
import {
  sanitizeText,
  isValidCoordinate,
  clampNumber,
  sanitizeImageUrl
} from "../utils/security";

const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/**
 * Reusable suggestion dropdown shared by both City/Locality and Building/Gate Address inputs
 */
function GeocodeDropdown({
  suggestions,
  isLoading,
  onSelect,
  onClose,
  emptyHint = "Type a city, street, landmark, or 6-digit PIN code"
}) {
  return (
    <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-lg shadow-lg border border-slate-200 overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-200">
      <div className="px-3 py-1.5 bg-slate-50 text-[11px] font-medium text-slate-500 flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" strokeWidth={1.75} />
              <span>Searching locations across India...</span>
            </>
          ) : (
            <span>Location Suggestions</span>
          )}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
        >
          Close
        </button>
      </div>

      {!isLoading && suggestions.length === 0 ? (
        <div className="px-3.5 py-2.5 text-xs text-slate-500">{emptyHint}</div>
      ) : (
        suggestions.map((item, idx) => (
          <button
            key={item.id || idx}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelect(item)}
            className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors duration-150 cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {item.title || item.name}
              </div>
              <span className="text-xs text-slate-500 block truncate">
                {item.displayName || item.formattedAddress || item.locality}
              </span>
            </div>
          </button>
        ))
      )}
    </div>
  );
}

export default function AddListingModal({ isOpen, onClose }) {
  const { addListing, user, isAuthenticated, setShowAuthModal, setAuthInitialMode } = useApp();

  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isAutoLocating, setIsAutoLocating] = useState(false);
  const [autoLocateStatus, setAutoLocateStatus] = useState("");
  const [isLocatingStatusApprox, setIsLocatingStatusApprox] = useState(false);

  // Live Autocomplete State (shared across City & Address fields)
  const [activeAutocompleteField, setActiveAutocompleteField] = useState(null); // 'locality' | 'address' | null
  const [autocompleteSuggestions, setAutocompleteSuggestions] = useState([]);
  const [isSearchingAutocomplete, setIsSearchingAutocomplete] = useState(false);

  const [formData, setFormData] = useState({
    title: "",
    category: "residential",
    locality: "BKC (Bandra Kurla Complex), Mumbai",
    address: "",
    lat: 19.0657,
    lng: 72.8687,
    hourlyPrice: 50,
    dailyPrice: 450,
    monthlyPrice: 6500,
    vehicleTypes: ["four_wheeler", "suv"],
    isCovered: true,
    hasCCTV: true,
    hasSecurity: true,
    hasEVCharging: false,
    hasValet: false,
    image: "https://images.unsplash.com/photo-1590674899484-d5640e854abe?auto=format&fit=crop&w=1000&q=80",
    openTime: "08:00",
    closeTime: "22:00",
    recurringDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    description: ""
  });

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const addressInputRef = useRef(null);
  const localityWrapperRef = useRef(null);
  const addressWrapperRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const abortControllerRef = useRef(null);
  const latestCoordsRef = useRef({ lat: formData.lat, lng: formData.lng });

  latestCoordsRef.current = { lat: formData.lat, lng: formData.lng };

  // Calculate AI Suggested Price dynamically based on category, locality, amenities
  const suggestedObj = calculateSuggestedPrice({
    category: formData.category,
    locality: formData.locality,
    isCovered: formData.isCovered,
    hasCCTV: formData.hasCCTV,
    hasSecurity: formData.hasSecurity,
    hasEVCharging: formData.hasEVCharging,
    vehicleType: formData.vehicleTypes[0] || "four_wheeler"
  });

  // Keep price synced with AI suggestion when parameters change
  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      hourlyPrice: suggestedObj.suggestedPrice,
      dailyPrice: suggestedObj.suggestedPrice * 8,
      monthlyPrice: suggestedObj.suggestedPrice * 120
    }));
  }, [
    formData.category,
    formData.locality,
    formData.isCovered,
    formData.hasCCTV,
    formData.hasSecurity,
    formData.hasEVCharging
  ]);

  // Close dropdowns cleanly on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      const inLocality = localityWrapperRef.current?.contains(e.target);
      const inAddress = addressWrapperRef.current?.contains(e.target);
      if (!inLocality && !inAddress) {
        setActiveAutocompleteField(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Cleanup pending debounce / fetch requests on modal close or unmount
  useEffect(() => {
    if (!isOpen) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      setActiveAutocompleteField(null);
    }
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [isOpen]);

  // Helper: sync Leaflet marker & map viewport
  const updatePinAndMap = (lat, lng, zoom = null) => {
    const cleanLat = Number(parseFloat(lat).toFixed(6));
    const cleanLng = Number(parseFloat(lng).toFixed(6));
    if (!Number.isFinite(cleanLat) || !Number.isFinite(cleanLng)) return;

    if (markerRef.current) {
      markerRef.current.setLatLng([cleanLat, cleanLng]);
    }
    if (mapInstanceRef.current) {
      const targetZoom = zoom ?? Math.max(mapInstanceRef.current.getZoom(), 15);
      mapInstanceRef.current.setView([cleanLat, cleanLng], targetZoom, { animate: true });
      mapInstanceRef.current.invalidateSize();
    }
  };

  // Reverse geocode coordinates after pin drag or map click
  const syncPinWithReverseGeocode = async (lat, lng, labelPrefix = "Exact Pin Updated") => {
    const newLat = Number(parseFloat(lat).toFixed(6));
    const newLng = Number(parseFloat(lng).toFixed(6));
    if (!Number.isFinite(newLat) || !Number.isFinite(newLng)) return;

    setFormData((prev) => ({ ...prev, lat: newLat, lng: newLng }));
    setIsLocatingStatusApprox(false);
    setAutoLocateStatus(`Updating exact street address for ${newLat.toFixed(4)}, ${newLng.toFixed(4)}...`);

    try {
      const geo = await atlasMaps.reverseGeocode(newLat, newLng);
      if (geo) {
        setFormData((prev) => ({
          ...prev,
          lat: newLat,
          lng: newLng,
          locality: geo.locality || prev.locality,
          address: geo.formattedAddress || prev.address
        }));
      }
      setAutoLocateStatus(`✓ ${labelPrefix}: ${newLat.toFixed(4)}, ${newLng.toFixed(4)} (Street address synced)`);
    } catch {
      setAutoLocateStatus(`✓ ${labelPrefix}: ${newLat.toFixed(4)}, ${newLng.toFixed(4)}`);
    }
  };

  // Initialize embedded 220px Leaflet Mini-Map when modal opens
  useEffect(() => {
    if (!isOpen) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      }
      return;
    }

    let resizeObserver = null;
    const initTimer = setTimeout(() => {
      if (!mapContainerRef.current) return;

      if (!mapInstanceRef.current) {
        const startLat = Number.isFinite(parseFloat(latestCoordsRef.current.lat))
          ? parseFloat(latestCoordsRef.current.lat)
          : 19.0657;
        const startLng = Number.isFinite(parseFloat(latestCoordsRef.current.lng))
          ? parseFloat(latestCoordsRef.current.lng)
          : 72.8687;

        const map = L.map(mapContainerRef.current, {
          center: [startLat, startLng],
          zoom: 15,
          zoomControl: true,
          attributionControl: false
        });

        // OpenStreetMap standard street tile layer
        L.tileLayer(ATLAS_MAP_STYLES.voyager.url, {
          maxZoom: 19
        }).addTo(map);

        // Custom Draggable Pin Marker
        const pinIcon = L.divIcon({
          className: "custom-listing-pin",
          html: `
            <div style="position: relative; display: flex; flex-direction: column; align-items: center; cursor: grab;">
              <div style="background: #047857; color: white; width: 32px; height: 32px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.25); border: 2px solid white;">
                <div style="transform: rotate(45deg); font-size: 13px; font-weight: 900; line-height: 1;">P</div>
              </div>
              <div style="width: 10px; height: 4px; background: rgba(0,0,0,0.3); border-radius: 50%; margin-top: 2px;"></div>
            </div>
          `,
          iconSize: [34, 40],
          iconAnchor: [17, 38]
        });

        const marker = L.marker([startLat, startLng], {
          draggable: true,
          icon: pinIcon
        }).addTo(map);

        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          syncPinWithReverseGeocode(pos.lat, pos.lng, "Exact Gate Pinned");
        });

        map.on("click", (e) => {
          marker.setLatLng([e.latlng.lat, e.latlng.lng]);
          syncPinWithReverseGeocode(e.latlng.lat, e.latlng.lng, "Exact Spot Pinned");
        });

        markerRef.current = marker;
        mapInstanceRef.current = map;

        // Ensure crisp tiles after modal open transition
        setTimeout(() => map.invalidateSize(), 150);
        setTimeout(() => map.invalidateSize(), 400);

        if (typeof ResizeObserver !== "undefined" && mapContainerRef.current) {
          resizeObserver = new ResizeObserver(() => {
            if (mapInstanceRef.current) {
              mapInstanceRef.current.invalidateSize();
            }
          });
          resizeObserver.observe(mapContainerRef.current);
        }
      }
    }, 120);

    return () => {
      clearTimeout(initTimer);
      if (resizeObserver) resizeObserver.disconnect();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      }
    };
  }, [isOpen]);

  // Keep Leaflet marker synchronized if coordinates change externally
  useEffect(() => {
    const latNum = parseFloat(formData.lat);
    const lngNum = parseFloat(formData.lng);
    if (markerRef.current && Number.isFinite(latNum) && Number.isFinite(lngNum)) {
      const curr = markerRef.current.getLatLng();
      if (Math.abs(curr.lat - latNum) > 0.000001 || Math.abs(curr.lng - lngNum) > 0.000001) {
        markerRef.current.setLatLng([latNum, lngNum]);
      }
    }
  }, [formData.lat, formData.lng]);

  if (!isOpen) return null;

  // Cancel any in-flight live autocomplete call
  const cancelPendingAutocomplete = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (abortControllerRef.current) abortControllerRef.current.abort();
  };

  // Trigger 350ms debounced forward geocoding (Photon + Nominatim India-bounded)
  const triggerDebouncedAutocomplete = (field, rawQuery) => {
    cancelPendingAutocomplete();
    const query = rawQuery.trim();

    // Quick static India hub matches for immediate feedback in City field
    const hubMatches =
      field === "locality"
        ? MAJOR_INDIAN_HUBS.filter((h) => !query || h.name.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 6)
            .map((h, i) => ({
              id: `hub_${i}_${h.name}`,
              title: h.name,
              name: h.name,
              displayName: `${h.city}, ${h.state} • Tier-${h.tier} Parking Hub`,
              formattedAddress: "",
              locality: h.name,
              lat: h.lat,
              lng: h.lng,
              source: `Tier-${h.tier} Hub`
            }))
        : [];

    if (query.length < 2) {
      setAutocompleteSuggestions(hubMatches);
      setIsSearchingAutocomplete(false);
      return;
    }

    if (hubMatches.length > 0) {
      setAutocompleteSuggestions(hubMatches);
    }

    setIsSearchingAutocomplete(true);
    debounceTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const remoteResults = await atlasMaps.autocompleteSearch(query, {
          limit: 6,
          signal: controller.signal
        });

        if (controller.signal.aborted) return;

        // Merge local hub matches (for locality) + remote Photon/Nominatim matches cleanly
        const merged = [...hubMatches];
        for (const r of remoteResults) {
          const isDup = merged.some(
            (m) =>
              m.title.toLowerCase() === r.title.toLowerCase() ||
              (Math.abs(m.lat - r.lat) < 0.002 && Math.abs(m.lng - r.lng) < 0.002)
          );
          if (!isDup) merged.push(r);
        }
        setAutocompleteSuggestions(merged.slice(0, 6));
      } catch (err) {
        if (err?.name !== "AbortError") {
          setAutocompleteSuggestions(hubMatches);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingAutocomplete(false);
        }
      }
    }, 350);
  };

  // Input change handler for both City/Locality & Address inputs
  const handleAutocompleteInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setActiveAutocompleteField(field);
    triggerDebouncedAutocomplete(field, value);
  };

  // Snap coordinates, city/address, and map pin immediately on suggestion selection
  const handleSelectSuggestion = (field, item) => {
    cancelPendingAutocomplete();
    setActiveAutocompleteField(null);
    setAutocompleteSuggestions([]);

    const snapLat = Number(parseFloat(item.lat).toFixed(6));
    const snapLng = Number(parseFloat(item.lng).toFixed(6));

    if (field === "locality") {
      const chosenLocality = item.locality || item.title || formData.locality;
      setFormData((prev) => ({
        ...prev,
        locality: chosenLocality,
        lat: snapLat,
        lng: snapLng
      }));
      updatePinAndMap(snapLat, snapLng, 14);
      setIsLocatingStatusApprox(false);
      setAutoLocateStatus(`✓ Snapped to ${chosenLocality} (${snapLat.toFixed(4)}, ${snapLng.toFixed(4)})`);
    } else {
      const chosenAddress = item.formattedAddress || item.displayName || item.title;
      const detectedLocality = item.locality || formData.locality;
      setFormData((prev) => ({
        ...prev,
        address: chosenAddress,
        locality: detectedLocality,
        lat: snapLat,
        lng: snapLng
      }));
      updatePinAndMap(snapLat, snapLng, 17);
      setIsLocatingStatusApprox(false);
      setAutoLocateStatus(
        `Address Pin Locked: ${snapLat.toFixed(4)}, ${snapLng.toFixed(4)}`
      );
    }
  };

  // Upgrade Auto-Locate: getCurrentPosition (500m threshold) + coarse IP detection
  const handleAutoLocateLive = async () => {
    cancelPendingAutocomplete();
    setActiveAutocompleteField(null);
    setIsAutoLocating(true);
    setAutoLocateStatus("Detecting GPS coordinates (high accuracy)...");

    try {
      const pos = await atlasMaps.getCurrentPositionDirect();
      const lat = Number(parseFloat(pos.lat).toFixed(6));
      const lng = Number(parseFloat(pos.lng).toFixed(6));
      const accuracy = Math.round(pos.accuracy || 5000);

      if (accuracy <= 500) {
        // Real mobile GPS or accurate Wi-Fi positioning -> reverse-geocode (zoom=18) & auto-fill all fields
        const geo = await atlasMaps.reverseGeocode(lat, lng);
        setFormData((prev) => ({
          ...prev,
          lat,
          lng,
          locality: geo?.locality || prev.locality,
          address: geo?.formattedAddress || prev.address
        }));
        updatePinAndMap(lat, lng, 17);
        setIsLocatingStatusApprox(false);
        setAutoLocateStatus(`✓ Exact GPS Pin Locked (±${accuracy}m)`);
      } else {
        // Coarse laptop / ISP IP approximation (> 500m): center map roughly, keep user address clean, focus address search box
        setFormData((prev) => ({
          ...prev,
          lat,
          lng
        }));
        updatePinAndMap(lat, lng, 12);
        const approxKm = accuracy >= 1000 ? Math.max(1, Math.round(accuracy / 1000)) : (accuracy / 1000).toFixed(1);
        setIsLocatingStatusApprox(true);
        setAutoLocateStatus(
          `Laptop/ISP approximate location detected (~${approxKm} km off). Search your street/PIN above or drag the map pin to your exact parking spot.`
        );
        setTimeout(() => {
          addressInputRef.current?.focus();
        }, 80);
      }
    } catch (err) {
      console.warn("Auto-locate error:", err);
      setIsLocatingStatusApprox(true);
      setAutoLocateStatus(
        "Unable to read GPS signal. Search your street/PIN above or drag the map pin to your exact parking spot."
      );
      setTimeout(() => {
        addressInputRef.current?.focus();
      }, 80);
    } finally {
      setIsAutoLocating(false);
    }
  };

  // Explicit "Center on Pin" button on Mini-Map
  const handleCenterOnPin = () => {
    const lat = parseFloat(latestCoordsRef.current.lat);
    const lng = parseFloat(latestCoordsRef.current.lng);
    if (mapInstanceRef.current && Number.isFinite(lat) && Number.isFinite(lng)) {
      mapInstanceRef.current.setView([lat, lng], Math.max(mapInstanceRef.current.getZoom(), 16), {
        animate: true
      });
      mapInstanceRef.current.invalidateSize();
    }
  };

  // Manual float entry for Latitude / Longitude inputs
  const handleCoordinateInputChange = (field, rawValue) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: rawValue };
      const nextLat = parseFloat(field === "lat" ? rawValue : next.lat);
      const nextLng = parseFloat(field === "lng" ? rawValue : next.lng);
      if (Number.isFinite(nextLat) && Number.isFinite(nextLng)) {
        updatePinAndMap(nextLat, nextLng);
      }
      return next;
    });
  };

  const handleToggleRecurringDay = (day) => {
    const current = [...formData.recurringDays];
    if (current.includes(day)) {
      setFormData({ ...formData, recurringDays: current.filter((d) => d !== day) });
    } else {
      setFormData({ ...formData, recurringDays: [...current, day] });
    }
  };

  // Final Form Submission: clean float coordinates & spatial indexing synced directly
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError("");

    if (!isAuthenticated || !user) {
      setSubmitError("Please sign in with an authenticated account to list a parking space.");
      if (setAuthInitialMode) setAuthInitialMode("login");
      if (setShowAuthModal) setShowAuthModal(true);
      return;
    }

    const cleanTitle = sanitizeText(formData.title, { maxLength: 120 });
    const cleanLocality = sanitizeText(formData.locality, { maxLength: 140 });
    const cleanAddress = sanitizeText(formData.address, { maxLength: 240 }) || `${cleanLocality}, India`;
    const cleanDescription =
      sanitizeText(formData.description, { maxLength: 600, allowNewlines: true }) ||
      "Verified parking bay listed by owner on PARKIT marketplace.";

    if (cleanTitle.length < 3) {
      setSubmitError("Parking space title must be at least 3 characters.");
      return;
    }
    if (cleanLocality.length < 2) {
      setSubmitError("Please enter a valid city or locality.");
      return;
    }

    const parsedLat = parseFloat(formData.lat);
    const parsedLng = parseFloat(formData.lng);
    if (!isValidCoordinate(parsedLat, parsedLng)) {
      setSubmitError("Invalid map coordinates. Latitude must be -90..90 and Longitude -180..180.");
      return;
    }
    const exactLat = Number(parsedLat.toFixed(6));
    const exactLng = Number(parsedLng.toFixed(6));

    // Index into PARKIT Spatial Grid without any random offset
    const spatialCell = getGlobalSpatialIndex(exactLat, exactLng);
    const safeHourly = clampNumber(formData.hourlyPrice, 20, 50000, 50);
    const safeDaily = clampNumber(formData.dailyPrice, 150, 500000, safeHourly * 8);
    const safeMonthly = clampNumber(formData.monthlyPrice, 1000, 5000000, safeHourly * 120);
    const safeImage = sanitizeImageUrl(formData.image);

    setIsSubmitting(true);
    try {
      await addListing({
        title: cleanTitle,
        category: formData.category,
        locality: cleanLocality,
        address: cleanAddress,
        lat: exactLat,
        lng: exactLng,
        latitude: exactLat,
        longitude: exactLng,
        spatialCell,
        hourlyPrice: safeHourly,
        dailyPrice: safeDaily,
        monthlyPrice: safeMonthly,
        vehicleTypes: formData.vehicleTypes,
        isCovered: formData.isCovered,
        hasCCTV: formData.hasCCTV,
        hasSecurity: formData.hasSecurity,
        hasEVCharging: formData.hasEVCharging,
        hasValet: formData.hasValet,
        image: safeImage,
        images: [safeImage],
        schedule: {
          openTime: formData.openTime,
          closeTime: formData.closeTime,
          recurringDays: formData.recurringDays,
          blockedDates: [],
          blockedSlots: [],
          spatialCell
        },
        description: cleanDescription
      });
      onClose();
    } catch (err) {
      setSubmitError(err?.message || "Failed to publish listing. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          className="relative w-full max-w-2xl bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
        >
          {/* Header */}
          <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                <Building2 className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="font-semibold text-base text-slate-900 tracking-tight">List a New Parking Space</h3>
                <p className="text-xs text-slate-500">
                  Set your location, availability, and hourly or monthly pricing
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors duration-150 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
            </button>
          </div>

          {!isAuthenticated || !user ? (
            <div className="p-8 text-center space-y-4">
              <div className="w-11 h-11 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                <Building2 className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <h4 className="text-lg font-semibold text-slate-900">Sign In Required</h4>
              <p className="text-xs text-slate-600 max-w-sm mx-auto">
                Sign in with your account to publish a parking listing.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (setAuthInitialMode) setAuthInitialMode("login");
                  if (setShowAuthModal) setShowAuthModal(true);
                }}
                className="w-full max-w-xs py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium transition-colors duration-150 cursor-pointer"
              >
                Sign In to Continue
              </button>
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5">
            {submitError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" strokeWidth={1.75} />
                <span>{submitError}</span>
              </div>
            )}
            {/* Title & Category */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Space Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g. Covered Society Bay"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 transition-colors duration-150"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Parking Type *
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 transition-colors duration-150"
                >
                  {PARKING_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} (Base ₹{cat.baseHourlyPrice}/hr)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* City / Locality & Full Address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* CITY / LOCALITY */}
              <div ref={localityWrapperRef} className="relative">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  City or Locality *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={formData.locality}
                    onFocus={() => {
                      setActiveAutocompleteField("locality");
                      triggerDebouncedAutocomplete("locality", formData.locality);
                    }}
                    onChange={(e) => handleAutocompleteInputChange("locality", e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setActiveAutocompleteField(null);
                    }}
                    placeholder="City, neighborhood, or PIN (e.g. Pune, 411001)"
                    className="w-full pl-3 pr-8 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 transition-colors duration-150"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
                </div>
                <span className="block text-[11px] text-slate-500 mt-1">
                  Search any city, town, or PIN across India
                </span>

                {activeAutocompleteField === "locality" && (
                  <GeocodeDropdown
                    suggestions={autocompleteSuggestions}
                    isLoading={isSearchingAutocomplete}
                    onSelect={(item) => handleSelectSuggestion("locality", item)}
                    onClose={() => setActiveAutocompleteField(null)}
                    emptyHint="Type at least 2 characters for suggestions"
                  />
                )}
              </div>

              {/* FULL BUILDING / GATE ADDRESS * */}
              <div ref={addressWrapperRef} className="relative">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Street / Gate Address *
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoLocateLive}
                    disabled={isAutoLocating}
                    className="text-xs font-medium text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    title="Auto-Locate via GPS"
                  >
                    <LocateFixed className={`w-3.5 h-3.5 ${isAutoLocating ? "animate-spin" : ""}`} strokeWidth={1.75} />
                    <span>{isAutoLocating ? "Locating..." : "Use GPS"}</span>
                  </button>
                </div>

                <div className="relative">
                  <input
                    ref={addressInputRef}
                    type="text"
                    required
                    maxLength={240}
                    value={formData.address}
                    onFocus={() => {
                      if (formData.address.trim().length >= 2) {
                        setActiveAutocompleteField("address");
                        triggerDebouncedAutocomplete("address", formData.address);
                      }
                    }}
                    onChange={(e) => handleAutocompleteInputChange("address", e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setActiveAutocompleteField(null);
                    }}
                    placeholder="Street address, landmark, or PIN"
                    className="w-full pl-3 pr-8 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 transition-colors duration-150"
                  />
                  {activeAutocompleteField === "address" && isSearchingAutocomplete ? (
                    <Loader2 className="w-4 h-4 text-emerald-700 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
                  ) : (
                    <Navigation className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
                  )}
                </div>
                <span className="block text-[11px] text-slate-500 mt-1">
                  Select a suggestion or drag the map pin below
                </span>

                {activeAutocompleteField === "address" && (
                  <GeocodeDropdown
                    suggestions={autocompleteSuggestions}
                    isLoading={isSearchingAutocomplete}
                    onSelect={(item) => handleSelectSuggestion("address", item)}
                    onClose={() => setActiveAutocompleteField(null)}
                    emptyHint="No matches yet — enter your street or PIN"
                  />
                )}
              </div>
            </div>

            {/* Coordinates Block & Interactive Mini-Map */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    required
                    value={formData.lat}
                    onChange={(e) => handleCoordinateInputChange("lat", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    required
                    value={formData.lng}
                    onChange={(e) => handleCoordinateInputChange("lng", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>
              </div>

              {autoLocateStatus && (
                <div
                  className={`p-3 rounded-lg text-xs font-medium flex items-start gap-2.5 border ${
                    isLocatingStatusApprox
                      ? "bg-amber-50 text-amber-900 border-amber-200"
                      : "bg-emerald-50 text-emerald-900 border-emerald-200"
                  }`}
                >
                  {isLocatingStatusApprox ? (
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                  ) : (
                    <CheckCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                  )}
                  <span className="flex-1 text-xs leading-snug">{autoLocateStatus}</span>
                </div>
              )}

              {/* Interactive Mini-Map */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <MapPin className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                    <span>Pin Location</span>
                  </label>
                  <span className="text-xs text-slate-500">
                    Drag pin or click map to adjust gate entry
                  </span>
                </div>

                <div className="relative w-full h-[220px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 z-0">
                  <div ref={mapContainerRef} className="w-full h-full z-0" />

                  <div className="absolute top-2.5 right-2.5 z-[400] bg-white px-2.5 py-1 rounded-md shadow-sm border border-slate-200 text-xs font-medium text-slate-700 pointer-events-none">
                    Map Pin
                  </div>

                  <button
                    type="button"
                    onClick={handleCenterOnPin}
                    className="absolute bottom-2.5 right-2.5 z-[400] flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-800 px-3 py-1.5 rounded-md shadow-sm border border-slate-200 text-xs font-medium transition-colors duration-150 cursor-pointer"
                    title="Center map view on pinned location"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                    <span>Center Pin</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Recommended Pricing Breakdown (Flattened) */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  Recommended Pricing
                </span>
                <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                  Suggested: ₹{suggestedObj.suggestedPrice}/hr
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {suggestedObj.breakdown.map((item, idx) => (
                  <div key={idx}>
                    <span className="text-slate-500 block text-[11px]">{item.label}</span>
                    <strong className="text-slate-900 font-medium tabular-nums">{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Custom Price Overrides */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Hourly Rate (₹) *
                </label>
                <input
                  type="number"
                  required
                  min="20"
                  max="50000"
                  value={formData.hourlyPrice}
                  onChange={(e) => setFormData({ ...formData, hourlyPrice: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Daily Rate (₹)
                </label>
                <input
                  type="number"
                  min="150"
                  max="500000"
                  value={formData.dailyPrice}
                  onChange={(e) => setFormData({ ...formData, dailyPrice: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Monthly Rate (₹)
                </label>
                <input
                  type="number"
                  min="1000"
                  max="5000000"
                  value={formData.monthlyPrice}
                  onChange={(e) => setFormData({ ...formData, monthlyPrice: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>
            </div>

            {/* Facilities Checkboxes */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Amenities
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <label className="p-2.5 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-700 flex items-center gap-2 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={formData.isCovered}
                    onChange={(e) => setFormData({ ...formData, isCovered: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>Covered Bay</span>
                </label>

                <label className="p-2.5 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-700 flex items-center gap-2 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={formData.hasCCTV}
                    onChange={(e) => setFormData({ ...formData, hasCCTV: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>CCTV</span>
                </label>

                <label className="p-2.5 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-700 flex items-center gap-2 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={formData.hasSecurity}
                    onChange={(e) => setFormData({ ...formData, hasSecurity: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>24/7 Guard</span>
                </label>

                <label className="p-2.5 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-700 flex items-center gap-2 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={formData.hasEVCharging}
                    onChange={(e) => setFormData({ ...formData, hasEVCharging: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>EV Charger</span>
                </label>
              </div>
            </div>

            {/* Operating Hours & Recurring Available Days */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Opens At
                  </label>
                  <input
                    type="time"
                    value={formData.openTime}
                    onChange={(e) => setFormData({ ...formData, openTime: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Closes At
                  </label>
                  <input
                    type="time"
                    value={formData.closeTime}
                    onChange={(e) => setFormData({ ...formData, closeTime: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Available Days
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS_OF_WEEK.map((day) => {
                    const isSelected = formData.recurringDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => handleToggleRecurringDay(day)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer border ${
                          isSelected
                            ? "bg-emerald-700 text-white border-emerald-700"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        {day.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Access Instructions
              </label>
              <textarea
                rows={2}
                maxLength={600}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Mention gate number, height clearance, or entry notes..."
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 transition-colors duration-150"
              />
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-medium text-sm rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>{isSubmitting ? "Publishing..." : "Publish Listing"}</span>
              </button>
            </div>
          </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
