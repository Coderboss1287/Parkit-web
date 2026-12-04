import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  MapContainer,
  TileLayer,
  LayersControl,
  LayerGroup,
  Marker,
  Popup,
  Polyline,
  CircleMarker,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents
} from "react-leaflet";
import {
  Navigation,
  ExternalLink,
  Compass,
  X,
  Car,
  Bike,
  Footprints,
  LocateFixed,
  Bookmark,
  Info
} from "lucide-react";
import atlasMaps from "../services/atlasMapsClient";
import { buildGoogleMapsNavigateUrl } from "../services/officialParkingService";
import {
  escapeHtml,
  isValidCoordinate,
  clampNumber,
  enforceActionCooldown
} from "../utils/security";

function formatMetricDistance(distanceKm) {
  const numKm = Number(distanceKm);
  if (!Number.isFinite(numKm) || numKm < 0) return "Nearby";
  const meters = Math.round(numKm * 1000);
  if (meters < 1000) return `${meters} m`;
  return `${numKm.toFixed(1)} km`;
}

function buildParkingIcon(listing, isSelected) {
  const isAvailable = listing.isAvailable;
  const isOfficial = Boolean(listing.isVerifiedOfficial);
  const safePrice = escapeHtml(String(clampNumber(listing.hourlyPrice, 0, 100000, 0)));

  let pinBg = "bg-white text-[#0F172A] border-[#CBD5E1]";
  let pointerColor = "bg-white border-r border-b border-[#CBD5E1]";

  if (isSelected) {
    pinBg = "bg-[#1D4ED8] text-white border-[#1D4ED8] ring-2 ring-[#1D4ED8]/25 scale-105";
    pointerColor = "bg-[#1D4ED8]";
  } else if (!isAvailable) {
    pinBg = "bg-slate-100 text-slate-400 border-slate-200";
    pointerColor = "bg-slate-100 border-r border-b border-slate-200";
  }

  const officialLabel = listing.officialMeta?.feeStatus === "Free" ? "Free" : "Public";
  const officialBadgeBg = isSelected ? "bg-white/20 text-white" : "bg-[#059669] text-white";

  const badgeContent = isOfficial
    ? `<span class="w-4 h-4 rounded ${officialBadgeBg} flex items-center justify-center font-semibold text-[10px]">P</span><span>${escapeHtml(officialLabel)}</span>`
    : `<span>₹${safePrice}</span><span class="text-[10px] font-normal ${isSelected ? "opacity-90" : "text-slate-500"}">/hr</span>`;

  const html = `
    <div class="custom-marker relative cursor-pointer group transition-transform duration-150 ${
      isSelected ? "scale-105 z-50" : "hover:scale-105"
    }">
      <div class="px-2.5 py-1 rounded-md ${pinBg} border shadow-sm font-semibold text-xs flex items-center gap-1 whitespace-nowrap">
        ${badgeContent}
      </div>
      <div class="w-2 h-2 ${pointerColor} rotate-45 mx-auto -mt-1"></div>
    </div>
  `;

  return L.divIcon({
    className: "leaflet-custom-pin",
    html,
    iconSize: isOfficial ? [86, 36] : [72, 36],
    iconAnchor: isOfficial ? [43, 32] : [36, 32]
  });
}

function buildUserCenterIcon(isLive) {
  return L.divIcon({
    className: "custom-pulsing-user-marker",
    html: `
      <div class="relative flex items-center justify-center w-8 h-8 pointer-events-none">
        <span class="absolute w-7 h-7 rounded-full bg-[#2563EB]/25 animate-ping"></span>
        <span class="relative w-4 h-4 rounded-full bg-[#2563EB] ${
          isLive ? "ring-4 ring-[#2563EB]/25" : "ring-4 ring-[#2563EB]/15"
        } border-2 border-white shadow-sm flex items-center justify-center">
          <span class="w-1.5 h-1.5 rounded-full bg-white"></span>
        </span>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });
}

function buildPoiIcon(type, name) {
  const safeName = escapeHtml(name || (type === "ev" ? "EV Charging Station" : "Petrol Pump"));
  const bgColor = type === "ev" ? "#059669" : "#0284C7";
  const ringColor = type === "ev" ? "#10B981" : "#1E40AF";
  const svg =
    type === "ev"
      ? `<svg viewBox="0 0 24 24" class="w-4 h-4 text-white fill-current" aria-hidden="true"><path d="M13 2L4.5 13.5h6L9.5 22l10-12.5h-6.2L13 2z"/></svg>`
      : `<svg viewBox="0 0 24 24" class="w-4 h-4 text-white" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17"/><path d="M15 11h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0v-7l-3-3"/><path d="M2 22h14"/><path d="M6 7h6v4H6z"/></svg>`;

  return L.divIcon({
    className: "poi-custom-marker",
    html: `
      <div
        class="w-8 h-8 rounded-full shadow-sm border-2 border-white flex items-center justify-center transition-transform duration-150 hover:scale-110"
        style="background-color:${bgColor};box-shadow:0 0 0 1px ${ringColor};"
        title="${safeName}"
      >
        ${svg}
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });
}

/**
 * Internal React-Leaflet bridge handling flyTo, panTo, route bounds, map clicks,
 * and LayersControl overlay toggle/pan events cleanly.
 */
function MapBehaviorController({
  mapRef,
  searchCoords,
  selectedListing,
  activeRoute,
  onMapClick,
  onMapViewportChange,
  onOverlayToggle,
  onPanMovedBeyondThreshold,
  onSearchCenterChanged
}) {
  const map = useMap();

  useEffect(() => {
    mapRef.current = map;
    const timer = setTimeout(() => map.invalidateSize(), 150);
    return () => {
      clearTimeout(timer);
      mapRef.current = null;
    };
  }, [map, mapRef]);

  useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;
      if (isValidCoordinate(lat, lng)) {
        onMapClick?.(lat, lng);
      }
    },
    moveend() {
      const center = map.getCenter();
      if (center && isValidCoordinate(center.lat, center.lng)) {
        onMapViewportChange?.({ lat: center.lat, lng: center.lng });
        onPanMovedBeyondThreshold?.({ lat: center.lat, lng: center.lng });
      }
    },
    overlayadd(e) {
      onOverlayToggle?.(e.name, true, map.getCenter());
    },
    overlayremove(e) {
      onOverlayToggle?.(e.name, false, map.getCenter());
    }
  });

  // Fly smoothly to updated search coordinates
  useEffect(() => {
    if (!searchCoords || !isValidCoordinate(searchCoords.lat, searchCoords.lng)) return;
    map.flyTo([searchCoords.lat, searchCoords.lng], 14, { duration: 1.0 });
    onSearchCenterChanged?.();
  }, [map, searchCoords?.lat, searchCoords?.lng, searchCoords?.searchSeq, onSearchCenterChanged]);

  // Smooth pan to selected listing when turn-by-turn route drawer is not overriding bounds
  useEffect(() => {
    if (
      selectedListing &&
      !activeRoute &&
      isValidCoordinate(selectedListing.lat, selectedListing.lng)
    ) {
      map.panTo([selectedListing.lat, selectedListing.lng], { animate: true, duration: 0.6 });
    }
  }, [map, selectedListing, activeRoute]);

  // Fit bounds smoothly when full turn-by-turn route opens
  useEffect(() => {
    if (activeRoute?.leafletCoords?.length > 1) {
      const bounds = L.latLngBounds(activeRoute.leafletCoords);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [60, 60] });
      }
    }
  }, [map, activeRoute]);

  return null;
}

export default function InteractiveMap({
  listings = [],
  selectedListing,
  onSelectListing,
  onOpenDetails,
  onBookListing,
  searchCoords,
  searchRadiusKm = 5,
  onRadiusChange,
  onCoordsChange,
  onMapViewportChange,
  userLocation,
  onLocateUser,
  savedSpotIds = [],
  onToggleSave,
  activeRoute: externalRoute,
  onClearRoute
}) {
  const mapRef = useRef(null);
  const routeCacheRef = useRef(new Map());
  const petrolAbortRef = useRef(null);
  const evAbortRef = useRef(null);
  const lastPetrolCenterRef = useRef(null);
  const lastEvCenterRef = useRef(null);

  const [petrolOverlayActive, setPetrolOverlayActive] = useState(false);
  const [evOverlayActive, setEvOverlayActive] = useState(false);
  const [petrolStations, setPetrolStations] = useState([]);
  const [evStations, setEvStations] = useState([]);
  const [poiStatus, setPoiStatus] = useState(null);

  const [selectionRoute, setSelectionRoute] = useState(null);
  const [internalRoute, setInternalRoute] = useState(null);
  const [routeProfile, setRouteProfile] = useState("driving");
  const [isRouting, setIsRouting] = useState(false);
  const [clickedAddress, setClickedAddress] = useState(null);

  const activeRoute = externalRoute || internalRoute;

  const initialCenter = useMemo(() => {
    const lat = isValidCoordinate(searchCoords?.lat, searchCoords?.lng) ? searchCoords.lat : 19.0760;
    const lng = isValidCoordinate(searchCoords?.lat, searchCoords?.lng) ? searchCoords.lng : 72.8777;
    return [lat, lng];
  }, []);

  const locCoords = useMemo(() => {
    if (isValidCoordinate(userLocation?.lat, userLocation?.lng)) return userLocation;
    if (isValidCoordinate(searchCoords?.lat, searchCoords?.lng)) return searchCoords;
    return null;
  }, [userLocation, searchCoords]);

  const isLiveLocation = Boolean(userLocation || searchCoords?.isLiveLocation);
  const userCenterIcon = useMemo(() => buildUserCenterIcon(isLiveLocation), [isLiveLocation]);

  const fetchOverpassOverlay = useCallback(
    async (category, explicitCenter = null) => {
      const isEv = category === "ev_charging_stations";
      const abortRef = isEv ? evAbortRef : petrolAbortRef;
      const lastCenterRef = isEv ? lastEvCenterRef : lastPetrolCenterRef;
      const setStations = isEv ? setEvStations : setPetrolStations;
      const nounPlural = isEv ? "EV chargers" : "petrol pumps";

      const mapCenter = mapRef.current?.getCenter?.();
      const center = isValidCoordinate(explicitCenter?.lat, explicitCenter?.lng)
        ? explicitCenter
        : mapCenter && isValidCoordinate(mapCenter.lat, mapCenter.lng)
        ? { lat: mapCenter.lat, lng: mapCenter.lng }
        : isValidCoordinate(searchCoords?.lat, searchCoords?.lng)
        ? searchCoords
        : isValidCoordinate(userLocation?.lat, userLocation?.lng)
        ? userLocation
        : { lat: 19.0760, lng: 72.8777 };

      if (!isValidCoordinate(center?.lat, center?.lng)) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setPoiStatus({
        tone: "loading",
        category,
        text: `Loading nearby ${nounPlural}...`
      });

      try {
        const res = await atlasMaps.getNearbyPlaces(center.lat, center.lng, category, 8000, {
          signal: controller.signal
        });
        if (controller.signal.aborted || res?.aborted) return;

        lastCenterRef.current = { lat: Number(center.lat), lng: Number(center.lng) };
        const places = Array.isArray(res?.places) ? res.places : [];
        setStations(places);

        if (places.length > 0) {
          setPoiStatus({
            tone: res.isFallback ? "fallback" : "ok",
            category,
            text: `Showing ${places.length} ${nounPlural}${res.isFallback ? " (verified directory)" : " nearby"}`
          });
        } else {
          setPoiStatus({
            tone: "empty",
            category,
            text: `No ${nounPlural} found within 8 km`
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setPoiStatus({
            tone: "empty",
            category,
            text: `Unable to load ${nounPlural} right now`
          });
        }
      }
    },
    [searchCoords, userLocation]
  );

  const handleOverlayToggle = useCallback(
    (overlayName, isAdded, center) => {
      if (overlayName === "Petrol Pumps") {
        setPetrolOverlayActive(isAdded);
        if (isAdded) {
          fetchOverpassOverlay("fuel_stations", center);
        } else {
          petrolAbortRef.current?.abort();
          setPetrolStations([]);
          if (!evOverlayActive) setPoiStatus(null);
        }
      } else if (overlayName === "EV Chargers") {
        setEvOverlayActive(isAdded);
        if (isAdded) {
          fetchOverpassOverlay("ev_charging_stations", center);
        } else {
          evAbortRef.current?.abort();
          setEvStations([]);
          if (!petrolOverlayActive) setPoiStatus(null);
        }
      }
    },
    [evOverlayActive, petrolOverlayActive, fetchOverpassOverlay]
  );

  const handlePanMovedBeyondThreshold = useCallback(
    (center) => {
      if (petrolOverlayActive && lastPetrolCenterRef.current) {
        const movedKm = atlasMaps.calculateHaversine(
          lastPetrolCenterRef.current.lat,
          lastPetrolCenterRef.current.lng,
          center.lat,
          center.lng
        )?.distanceKm;
        if (Number.isFinite(movedKm) && movedKm > 2) {
          fetchOverpassOverlay("fuel_stations", center);
        }
      }
      if (evOverlayActive && lastEvCenterRef.current) {
        const movedKm = atlasMaps.calculateHaversine(
          lastEvCenterRef.current.lat,
          lastEvCenterRef.current.lng,
          center.lat,
          center.lng
        )?.distanceKm;
        if (Number.isFinite(movedKm) && movedKm > 2) {
          fetchOverpassOverlay("ev_charging_stations", center);
        }
      }
    },
    [petrolOverlayActive, evOverlayActive, fetchOverpassOverlay]
  );

  const handleSearchCenterChanged = useCallback(() => {
    setInternalRoute(null);
    setSelectionRoute(null);
    setClickedAddress(null);
  }, []);

  const handleMapClick = useCallback(async (lat, lng) => {
    try {
      enforceActionCooldown("map_reverse_geocode", 700);
    } catch {
      setClickedAddress({ lat, lng, text: `${lat.toFixed(4)}, ${lng.toFixed(4)}`, loading: false });
      return;
    }
    setClickedAddress({ lat, lng, text: "Finding street address...", loading: true });
    try {
      const rev = await atlasMaps.reverseGeocode(lat, lng);
      setClickedAddress({ lat, lng, text: rev.displayName, source: rev.source, loading: false });
    } catch {
      setClickedAddress({ lat, lng, text: `${lat.toFixed(4)}, ${lng.toFixed(4)}`, loading: false });
    }
  }, []);

  // Automatic live selection route from userLocation (or searchCoords fallback) to selected spot
  useEffect(() => {
    if (!selectedListing || !isValidCoordinate(selectedListing.lat, selectedListing.lng)) {
      setSelectionRoute(null);
      return;
    }

    const origin = isValidCoordinate(userLocation?.lat, userLocation?.lng)
      ? userLocation
      : isValidCoordinate(searchCoords?.lat, searchCoords?.lng)
      ? searchCoords
      : null;

    if (!origin) {
      setSelectionRoute(null);
      return;
    }

    const hav = atlasMaps.calculateHaversine(
      origin.lat,
      origin.lng,
      selectedListing.lat,
      selectedListing.lng
    );
    const straightKm = Number((hav?.distanceKm || 0).toFixed(2));
    const straightEtaMin = Math.max(
      1,
      Math.round(straightKm < 0.35 ? (straightKm / 4.8) * 60 : (straightKm / 22) * 60)
    );
    const fallbackRoute = {
      listingId: selectedListing.id,
      distanceKm: straightKm,
      durationMinutes: straightEtaMin,
      leafletCoords: [
        [origin.lat, origin.lng],
        [selectedListing.lat, selectedListing.lng]
      ],
      isStreetRoute: false
    };

    const cacheKey = `${Number(origin.lat).toFixed(4)},${Number(origin.lng).toFixed(4)}->${Number(selectedListing.lat).toFixed(4)},${Number(selectedListing.lng).toFixed(4)}`;
    const cached = routeCacheRef.current.get(cacheKey);
    if (cached) {
      setSelectionRoute({
        ...cached,
        listingId: selectedListing.id
      });
      return;
    }

    setSelectionRoute(fallbackRoute);

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${selectedListing.lng},${selectedListing.lat}?overview=full&geometries=geojson`;
        const resp = await fetch(url, { signal: controller.signal });
        if (!resp.ok) return;
        const data = await resp.json();
        const route = data?.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return;

        const leafletCoords = coords.map(([lng, lat]) => [lat, lng]);
        const distanceKm = Number(((route.distance || 0) / 1000).toFixed(2));
        const durationMinutes = Math.max(1, Math.round((route.duration || 0) / 60));
        const resolved = {
          leafletCoords,
          distanceKm,
          durationMinutes,
          isStreetRoute: true
        };
        routeCacheRef.current.set(cacheKey, resolved);

        if (!controller.signal.aborted) {
          setSelectionRoute({
            ...resolved,
            listingId: selectedListing.id
          });
        }
      } catch {
        // Retain geodesic fallback silently if offline or throttled
      }
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    selectedListing?.id,
    selectedListing?.lat,
    selectedListing?.lng,
    userLocation?.lat,
    userLocation?.lng,
    searchCoords?.lat,
    searchCoords?.lng
  ]);

  const handleCalculateRoute = async (targetListing, profile = routeProfile) => {
    const origin = userLocation || searchCoords || { lat: 19.0760, lng: 72.8777 };
    if (
      !isValidCoordinate(origin?.lat, origin?.lng) ||
      !isValidCoordinate(targetListing?.lat, targetListing?.lng)
    ) {
      return;
    }
    try {
      enforceActionCooldown("map_route", 800);
    } catch {
      return;
    }
    setIsRouting(true);
    try {
      const res = await atlasMaps.calculateRoute(
        origin.lat,
        origin.lng,
        targetListing.lat,
        targetListing.lng,
        profile
      );
      setInternalRoute({
        ...res,
        destinationTitle: targetListing.title,
        destinationAddress: targetListing.address,
        targetListing
      });
    } catch (err) {
      console.error("Route calculation error:", err);
    } finally {
      setIsRouting(false);
    }
  };

  const handleProfileSwitch = (newProfile) => {
    setRouteProfile(newProfile);
    if (activeRoute?.targetListing) {
      handleCalculateRoute(activeRoute.targetListing, newProfile);
    }
  };

  const handleCloseRoute = () => {
    setInternalRoute(null);
    if (onClearRoute) onClearRoute();
  };

  useEffect(() => {
    return () => {
      petrolAbortRef.current?.abort();
      evAbortRef.current?.abort();
    };
  }, []);

  const displayedRouteCoords =
    activeRoute?.leafletCoords?.length > 0
      ? activeRoute.leafletCoords
      : selectionRoute?.leafletCoords?.length > 0
      ? selectionRoute.leafletCoords
      : null;

  return (
    <div className="relative z-0 w-full h-full min-h-[500px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex flex-col">
      <MapContainer
        center={initialCenter}
        zoom={13}
        maxZoom={19}
        zoomControl={false}
        className="w-full h-full min-h-[500px] z-0"
      >
        <ZoomControl position="bottomright" />

        <MapBehaviorController
          mapRef={mapRef}
          searchCoords={searchCoords}
          selectedListing={selectedListing}
          activeRoute={activeRoute}
          onMapClick={handleMapClick}
          onMapViewportChange={onMapViewportChange}
          onOverlayToggle={handleOverlayToggle}
          onPanMovedBeyondThreshold={handlePanMovedBeyondThreshold}
          onSearchCenterChanged={handleSearchCenterChanged}
        />

        <LayersControl position="topright">
          <LayersControl.BaseLayer checked name="Standard Map">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
            />
          </LayersControl.BaseLayer>

          <LayersControl.BaseLayer name="Satellite">
            <TileLayer
              attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxNativeZoom={17}
              maxZoom={19}
            />
          </LayersControl.BaseLayer>

          <LayersControl.Overlay name="Petrol Pumps">
            <LayerGroup>
              {petrolStations.map((p) => {
                if (!isValidCoordinate(p?.latitude, p?.longitude)) return null;
                return (
                  <Marker
                    key={p.id || `fuel-${p.latitude}-${p.longitude}`}
                    position={[p.latitude, p.longitude]}
                    icon={buildPoiIcon("fuel", p.name)}
                    zIndexOffset={250}
                  >
                    <Popup maxWidth={280}>
                      <div className="min-w-[205px] font-sans text-slate-900">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[10px] font-semibold text-white bg-[#0284C7] px-2 py-0.5 rounded-full">
                            Petrol Pump
                          </span>
                          <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                            {formatMetricDistance(p.distance_km)}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 leading-snug">
                          {p.name || "Petrol Pump"}
                        </div>
                        {(p.operator || p.brand || p.tags?.operator || p.tags?.brand) && (
                          <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                            Operator: {p.operator || p.brand || p.tags?.operator || p.tags?.brand}
                          </div>
                        )}
                        {p.address && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{p.address}</div>
                        )}
                        <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-slate-200">
                          <a
                            href={buildGoogleMapsNavigateUrl(p.latitude, p.longitude)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 text-center py-1 px-2 rounded-md bg-[#1D4ED8] text-white text-[11px] font-semibold no-underline"
                          >
                            Navigate ↗
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              mapRef.current?.flyTo(
                                [p.latitude, p.longitude],
                                Math.max(mapRef.current.getZoom(), 15),
                                { duration: 0.6 }
                              );
                              setClickedAddress({
                                lat: p.latitude,
                                lng: p.longitude,
                                text: p.address ? `${p.name} (${p.address})` : p.name,
                                source: "Petrol Pump",
                                loading: false
                              });
                            }}
                            className="py-1 px-2.5 rounded-md bg-slate-50 text-[#0F172A] border border-slate-300 text-[11px] font-semibold cursor-pointer"
                          >
                            Select
                          </button>
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </LayerGroup>
          </LayersControl.Overlay>

          <LayersControl.Overlay name="EV Chargers">
            <LayerGroup>
              {evStations.map((p) => {
                if (!isValidCoordinate(p?.latitude, p?.longitude)) return null;
                return (
                  <Marker
                    key={p.id || `ev-${p.latitude}-${p.longitude}`}
                    position={[p.latitude, p.longitude]}
                    icon={buildPoiIcon("ev", p.name)}
                    zIndexOffset={250}
                  >
                    <Popup maxWidth={280}>
                      <div className="min-w-[205px] font-sans text-slate-900">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[10px] font-semibold text-white bg-[#059669] px-2 py-0.5 rounded-full">
                            EV Charging
                          </span>
                          <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                            {formatMetricDistance(p.distance_km)}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 leading-snug">
                          {p.name || "EV Charging Station"}
                        </div>
                        {(p.operator || p.brand || p.tags?.operator || p.tags?.brand) && (
                          <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                            Operator: {p.operator || p.brand || p.tags?.operator || p.tags?.brand}
                          </div>
                        )}
                        {p.power && (
                          <div className="text-[11px] font-medium text-[#059669] mt-0.5">
                            Output: {p.power}
                          </div>
                        )}
                        {p.address && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{p.address}</div>
                        )}
                        <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-slate-200">
                          <a
                            href={buildGoogleMapsNavigateUrl(p.latitude, p.longitude)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 text-center py-1 px-2 rounded-md bg-[#1D4ED8] text-white text-[11px] font-semibold no-underline"
                          >
                            Navigate ↗
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              mapRef.current?.flyTo(
                                [p.latitude, p.longitude],
                                Math.max(mapRef.current.getZoom(), 15),
                                { duration: 0.6 }
                              );
                              setClickedAddress({
                                lat: p.latitude,
                                lng: p.longitude,
                                text: p.address ? `${p.name} (${p.address})` : p.name,
                                source: "EV Charging Station",
                                loading: false
                              });
                            }}
                            className="py-1 px-2.5 rounded-md bg-slate-50 text-[#0F172A] border border-slate-300 text-[11px] font-semibold cursor-pointer"
                          >
                            Select
                          </button>
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </LayerGroup>
          </LayersControl.Overlay>
        </LayersControl>

        {/* User / Search Origin Marker */}
        {locCoords && (
          <Marker
            position={[locCoords.lat, locCoords.lng]}
            icon={userCenterIcon}
            zIndexOffset={950}
          >
            <Tooltip direction="top" offset={[0, -10]}>
              <span className="font-medium text-xs text-slate-900">
                {locCoords.label || (isLiveLocation ? "You are here" : "Searched Location")}
              </span>
            </Tooltip>
          </Marker>
        )}

        {/* Active / Selection Route Polyline */}
        {displayedRouteCoords && (
          <>
            <Polyline
              positions={displayedRouteCoords}
              pathOptions={{
                color: "#93C5FD",
                weight: 8,
                opacity: 0.78,
                lineCap: "round",
                lineJoin: "round"
              }}
            />
            <Polyline
              positions={displayedRouteCoords}
              pathOptions={{
                color: "#1D4ED8",
                weight: 4.5,
                opacity: 0.98,
                lineCap: "round",
                lineJoin: "round"
              }}
            />
            <CircleMarker
              center={displayedRouteCoords[0]}
              radius={4.5}
              pathOptions={{
                color: "#1D4ED8",
                weight: 2.5,
                fillColor: "#FFFFFF",
                fillOpacity: 1
              }}
            />
            <CircleMarker
              center={displayedRouteCoords[displayedRouteCoords.length - 1]}
              radius={4.5}
              pathOptions={{
                color: "#1D4ED8",
                weight: 2.5,
                fillColor: "#FFFFFF",
                fillOpacity: 1
              }}
            />
          </>
        )}

        {/* Parking Bay Price Markers */}
        {listings.map((listing) => {
          if (!isValidCoordinate(listing?.lat, listing?.lng)) return null;
          const isSelected = selectedListing?.id === listing.id;
          return (
            <Marker
              key={listing.id}
              position={[listing.lat, listing.lng]}
              icon={buildParkingIcon(listing, isSelected)}
              zIndexOffset={isSelected ? 1000 : 100}
              eventHandlers={{
                click: () => onSelectListing?.(listing)
              }}
            />
          );
        })}
      </MapContainer>

      {/* Top-Left Minimal Controls: Radius Selector, My Current Location GPS & Overlay Status */}
      <div className="absolute top-3 left-3 z-20 flex flex-col items-start gap-1.5 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          {typeof onRadiusChange === "function" && (
            <div
              role="group"
              aria-label="Map search radius"
              className="bg-white/95 p-0.5 rounded-lg border border-slate-200 shadow-sm inline-flex items-center text-xs font-medium"
            >
              {[2, 5, 10].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRadiusChange(r)}
                  className={`px-2 py-1 rounded-md transition-colors duration-150 cursor-pointer tabular-nums ${
                    Number(searchRadiusKm) === r
                      ? "bg-[#0F172A] text-white"
                      : "text-slate-600 hover:text-[#0F172A] hover:bg-slate-50"
                  }`}
                >
                  {r} km
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onLocateUser}
            className="px-2.5 py-1.5 bg-white/95 hover:bg-slate-50 text-slate-700 hover:text-[#1D4ED8] rounded-lg shadow-sm border border-slate-200 transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium"
            title="Use My Current Location (GPS)"
            aria-label="Use My Current Location (GPS)"
          >
            <LocateFixed className="w-3.5 h-3.5 text-[#1D4ED8]" strokeWidth={1.75} />
            <span className="hidden sm:inline">My Location</span>
          </button>
        </div>

        {poiStatus && !clickedAddress && (
          <div className="pointer-events-auto bg-white/95 backdrop-blur-sm border border-slate-200 rounded-full px-3 py-1 shadow-sm inline-flex items-center gap-2 text-[11px] font-medium text-[#0F172A]">
            <span
              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                poiStatus.tone === "loading"
                  ? "bg-[#1D4ED8] animate-pulse"
                  : poiStatus.category === "ev_charging_stations"
                  ? "bg-[#059669]"
                  : "bg-[#0284C7]"
              }`}
            />
            <span>{poiStatus.text}</span>
          </div>
        )}
      </div>

      {/* Reverse Geocode Click Toast */}
      {clickedAddress && (
        <div className="absolute top-14 left-3 right-3 sm:right-auto sm:max-w-md z-30 bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-md border border-slate-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="w-4 h-4 text-slate-300 flex-shrink-0" strokeWidth={1.75} />
            <div className="text-xs truncate">
              <span className="text-[11px] text-slate-400 font-medium block">
                {clickedAddress.source || "Location Details"}
              </span>
              <span className="font-medium text-white">{clickedAddress.text}</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => {
                onCoordsChange?.({
                  lat: clickedAddress.lat,
                  lng: clickedAddress.lng,
                  locality: clickedAddress.text
                });
                setClickedAddress(null);
              }}
              className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white font-medium text-xs rounded-md transition-colors duration-150 cursor-pointer"
            >
              Search Here
            </button>
            <button
              type="button"
              onClick={() => setClickedAddress(null)}
              className="p-1 text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Active In-App Turn-by-Turn Route Drawer */}
      {activeRoute && (
        <div className="absolute bottom-4 left-4 right-4 md:left-6 md:right-auto md:w-[390px] z-30 bg-slate-900 text-white rounded-xl p-4 shadow-md border border-slate-700 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-slate-400 block">
                Turn-by-turn route
              </span>
              <h4 className="text-sm font-semibold text-white mt-0.5 truncate">
                {activeRoute.destinationTitle || "Destination Route"}
              </h4>
              <p className="text-xs text-slate-400 truncate">{activeRoute.destinationAddress}</p>
            </div>

            <button
              type="button"
              onClick={handleCloseRoute}
              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 bg-slate-800 p-2.5 rounded-lg border border-slate-700 text-center">
            <div>
              <span className="text-[11px] text-slate-400 block">Distance</span>
              <span className="text-sm font-semibold text-white">{activeRoute.distanceKm} km</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Est. Time</span>
              <span className="text-sm font-semibold text-emerald-400">
                {activeRoute.durationMinutes} min
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Direct</span>
              <span className="text-xs font-mono font-medium text-slate-300 block mt-0.5">
                {activeRoute.straightDistanceKm} km
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 font-medium text-xs">Travel mode</span>
            <div className="flex gap-1 bg-slate-800 p-1 rounded-lg">
              {[
                { id: "driving", label: "Car", Icon: Car },
                { id: "cycling", label: "Bike", Icon: Bike },
                { id: "walking", label: "Walk", Icon: Footprints }
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleProfileSwitch(id)}
                  className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition-colors duration-150 cursor-pointer ${
                    routeProfile === id
                      ? "bg-blue-700 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={1.75} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {activeRoute.steps && activeRoute.steps.length > 0 && (
            <div className="border-t border-slate-800 pt-2 space-y-1">
              <span className="text-[11px] font-medium text-slate-400">
                Directions ({activeRoute.steps.length} steps)
              </span>
              <div className="max-h-28 overflow-y-auto pr-1 space-y-1 text-xs text-slate-300">
                {activeRoute.steps.slice(0, 10).map((st, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between bg-slate-800 px-2.5 py-1 rounded-md"
                  >
                    <span className="truncate pr-2">
                      {idx + 1}. {st.instruction}
                    </span>
                    <span className="text-slate-400 flex-shrink-0 font-medium tabular-nums">
                      {st.distance_meters > 1000
                        ? `${(st.distance_meters / 1000).toFixed(1)} km`
                        : `${Math.round(st.distance_meters)} m`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Compact Floating Bottom-Left Selection & Route HUD */}
      {selectedListing && !activeRoute && (
        <div className="absolute bottom-3 left-3 right-14 sm:right-auto sm:max-w-[520px] z-20 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#1D4ED8] flex-shrink-0" />
              <h4 className="text-xs sm:text-sm font-semibold text-[#0F172A] truncate">
                {selectedListing.title}
              </h4>
              {selectedListing.isVerifiedOfficial ? (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-[#10B981] border border-emerald-200/80 flex-shrink-0">
                  {selectedListing.officialMeta?.feeStatus || "Public"}
                </span>
              ) : (
                <span className="text-xs font-semibold text-[#0F172A] tabular-nums flex-shrink-0">
                  ₹{selectedListing.hourlyPrice}/hr
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] tabular-nums whitespace-nowrap">
                <Navigation className="w-3 h-3 text-[#1D4ED8]" strokeWidth={2} />
                {selectionRoute
                  ? `${formatMetricDistance(selectionRoute.distanceKm)} • ${selectionRoute.durationMinutes} min`
                  : selectedListing.distanceKm !== undefined
                  ? formatMetricDistance(selectedListing.distanceKm)
                  : "Nearby"}
              </span>
              <span className="text-slate-300">•</span>
              <span className="truncate text-[11px] text-slate-500">
                {selectionRoute?.isStreetRoute ? "Live driving route" : "Direct distance"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {onToggleSave && (
              <button
                type="button"
                onClick={() => onToggleSave(selectedListing.id)}
                className={`p-1.5 rounded-lg border transition-colors duration-150 cursor-pointer ${
                  Array.isArray(savedSpotIds) && savedSpotIds.includes(selectedListing.id)
                    ? "bg-blue-50 border-blue-200 text-[#1D4ED8]"
                    : "bg-white border-slate-200 text-slate-500 hover:text-[#0F172A] hover:bg-slate-50"
                }`}
                title="Save parking spot"
                aria-label="Save parking spot"
              >
                <Bookmark className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            )}

            <button
              type="button"
              onClick={() => handleCalculateRoute(selectedListing)}
              disabled={isRouting}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 hover:text-[#1D4ED8] transition-colors duration-150 cursor-pointer disabled:opacity-60"
              title="Turn-by-turn directions"
              aria-label="Turn-by-turn directions"
            >
              <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => (onOpenDetails ? onOpenDetails(selectedListing) : onSelectListing?.(selectedListing))}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 hover:text-[#0F172A] transition-colors duration-150 cursor-pointer"
              title="Inspect bay details"
              aria-label="Inspect bay details"
            >
              <Info className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>

            {selectedListing.isVerifiedOfficial ? (
              <a
                href={buildGoogleMapsNavigateUrl(selectedListing.lat, selectedListing.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Navigate</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onBookListing
                    ? onBookListing(selectedListing)
                    : onOpenDetails?.(selectedListing)
                }
                className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap"
              >
                <span>Book Bay →</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectListing?.(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 transition-colors duration-150 cursor-pointer"
              title="Dismiss selection"
              aria-label="Dismiss selection"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
