import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {
  Navigation,
  ExternalLink,
  Zap,
  Fuel,
  Compass,
  X,
  Car,
  Bike,
  Footprints,
  LocateFixed,
  Bookmark,
  Hexagon,
  Info
} from "lucide-react";
import atlasMaps, { ATLAS_MAP_STYLES } from "../services/atlasMapsClient";
import { buildGoogleMapsNavigateUrl } from "../services/officialParkingService";
import { buildHexSearchGrid } from "../utils/spatialSearch";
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

export default function InteractiveMap({
  listings,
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
  onGetDirections,
  onLocateUser,
  savedSpotIds = [],
  onToggleSave,
  activeRoute: externalRoute,
  onClearRoute
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const hexGridLayerRef = useRef(null);
  const markersLayerRef = useRef(null);
  const userMarkerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const poiLayerRef = useRef(null);
  const routeCacheRef = useRef(new Map());

  // Map state
  const [currentStyle, setCurrentStyle] = useState("voyager");
  const [showHexGrid, setShowHexGrid] = useState(true);
  const [selectionRoute, setSelectionRoute] = useState(null);
  const [internalRoute, setInternalRoute] = useState(null);
  const [routeProfile, setRouteProfile] = useState("driving");
  const [isRouting, setIsRouting] = useState(false);
  const [nearbyPoiType, setNearbyPoiType] = useState(null);
  const [isScanningPoi, setIsScanningPoi] = useState(false);
  const [clickedAddress, setClickedAddress] = useState(null);

  const activeRoute = externalRoute || internalRoute;

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialLat = searchCoords?.lat || 19.0760;
    const initialLng = searchCoords?.lng || 72.8777;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 13,
      zoomControl: false,
      attributionControl: false
    });

    const initialStyleConfig = ATLAS_MAP_STYLES[currentStyle] || ATLAS_MAP_STYLES.voyager;
    tileLayerRef.current = L.tileLayer(initialStyleConfig.url, {
      subdomains: initialStyleConfig.subdomains || "abc",
      attribution: initialStyleConfig.attribution,
      maxZoom: initialStyleConfig.maxZoom || 20
    }).addTo(map);

    // Apply CSS filter ONLY to tilePane so markers and routes keep true colors
    const tilePane = map.getPane("tilePane");
    if (tilePane) {
      tilePane.style.filter = initialStyleConfig.filter || "none";
    }

    // Flat architectural zoom controls + clean attribution
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);

    hexGridLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    poiLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    // Invalidate size after layout render to eliminate grey borders/gaps
    setTimeout(() => map.invalidateSize(), 150);

    // Click on map -> Reverse Geocode via OpenStreetMap
    map.on("click", async (e) => {
      const { lat, lng } = e.latlng;
      if (!isValidCoordinate(lat, lng)) return;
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
    });

    map.on("moveend", () => {
      if (!onMapViewportChange) return;
      const center = map.getCenter();
      if (center && isValidCoordinate(center.lat, center.lng)) {
        onMapViewportChange({ lat: center.lat, lng: center.lng });
      }
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Tile layer switcher with clean subdomain & attribution replacement
  const handleStyleChange = (styleKey) => {
    setCurrentStyle(styleKey);
    const styleObj = ATLAS_MAP_STYLES[styleKey] || ATLAS_MAP_STYLES.voyager;
    if (mapInstanceRef.current && styleObj) {
      if (tileLayerRef.current) {
        tileLayerRef.current.remove();
      }
      tileLayerRef.current = L.tileLayer(styleObj.url, {
        subdomains: styleObj.subdomains || "abc",
        attribution: styleObj.attribution,
        maxZoom: styleObj.maxZoom || 20
      }).addTo(mapInstanceRef.current);
      tileLayerRef.current.bringToBack();

      const tilePane = mapInstanceRef.current.getPane("tilePane");
      if (tilePane) {
        tilePane.style.filter = styleObj.filter || "none";
      }
    }
  };

  // Fly cleanly to new search coordinates whenever location changes & clear stale route/click overlay
  useEffect(() => {
    if (!mapInstanceRef.current || !searchCoords) return;
    if (!isValidCoordinate(searchCoords.lat, searchCoords.lng)) return;
    mapInstanceRef.current.flyTo([searchCoords.lat, searchCoords.lng], 14, {
      duration: 1.0
    });
    setInternalRoute(null);
    setSelectionRoute(null);
    setClickedAddress(null);
    if (routeLayerRef.current) {
      routeLayerRef.current.clearLayers();
    }
  }, [searchCoords?.lat, searchCoords?.lng, searchCoords?.searchSeq]);

  // Search center / live GPS marker
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }

    const locCoords = userLocation || (isValidCoordinate(searchCoords?.lat, searchCoords?.lng) ? searchCoords : null);
    if (!locCoords) return;

    const isLive = Boolean(userLocation || searchCoords?.isLiveLocation);
    const centerLabel = escapeHtml(locCoords.label || (isLive ? "You are here" : "Searched Location"));

    const userPulsingIcon = L.divIcon({
      className: "custom-pulsing-user-marker",
      html: `
        <div class="relative flex items-center justify-center w-7 h-7 pointer-events-none">
          <span class="relative w-4 h-4 rounded-full ${isLive ? "bg-blue-700 ring-4 ring-blue-700/20" : "bg-slate-900 ring-4 ring-slate-900/15"} border-2 border-white shadow-sm flex items-center justify-center">
            <span class="w-1.5 h-1.5 rounded-full bg-white"></span>
          </span>
        </div>
      `,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });

    userMarkerRef.current = L.marker([locCoords.lat, locCoords.lng], {
      icon: userPulsingIcon,
      zIndexOffset: 950
    })
      .bindTooltip(`<div class="font-medium text-xs text-slate-900 px-1 py-0.5">${centerLabel}</div>`, {
        permanent: false,
        direction: "top",
        offset: [0, -10]
      })
      .addTo(mapInstanceRef.current);
  }, [userLocation, searchCoords?.lat, searchCoords?.lng, searchCoords?.isLiveLocation, searchCoords?.label]);

  // Architectural Hexagonal Spatial Search Grid Overlay (powered by spatialSearch.js)
  useEffect(() => {
    if (!mapInstanceRef.current || !hexGridLayerRef.current) return;
    hexGridLayerRef.current.clearLayers();

    if (!showHexGrid || !isValidCoordinate(searchCoords?.lat, searchCoords?.lng)) {
      return;
    }

    const radiusKm = clampNumber(searchRadiusKm, 1, 50, 5);
    const { cells } = buildHexSearchGrid(searchCoords.lat, searchCoords.lng, radiusKm, listings);

    cells.forEach((cell) => {
      L.polygon(cell.vertices, {
        color: "#1D4ED8",
        weight: 1,
        opacity: cell.hasListings ? 0.55 : 0.3,
        fillColor: cell.hasListings ? "#10B981" : "#1D4ED8",
        fillOpacity: cell.hasListings ? 0.12 : 0.04,
        interactive: false
      }).addTo(hexGridLayerRef.current);
    });

    // Outer boundary ring for active search radius
    L.circle([searchCoords.lat, searchCoords.lng], {
      radius: radiusKm * 1000,
      color: "#1D4ED8",
      weight: 1,
      opacity: 0.3,
      dashArray: "4, 6",
      fill: false,
      interactive: false
    }).addTo(hexGridLayerRef.current);
  }, [showHexGrid, searchCoords?.lat, searchCoords?.lng, searchRadiusKm, listings]);

  // Parking Spot Price Pill Markers
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current) return;
    markersLayerRef.current.clearLayers();

    listings.forEach((listing) => {
      if (!isValidCoordinate(listing?.lat, listing?.lng)) return;
      const isSelected = selectedListing?.id === listing.id;
      const isAvailable = listing.isAvailable;
      const isOfficial = Boolean(listing.isVerifiedOfficial);
      const safePrice = escapeHtml(String(clampNumber(listing.hourlyPrice, 0, 100000, 0)));

      let pinBg = isOfficial ? "bg-emerald-700" : "bg-blue-700";
      let pinBorder = "border-white";
      let pointerColor = isOfficial ? "bg-emerald-700" : "bg-blue-700";

      if (isSelected) {
        pinBg = "bg-slate-900";
        pinBorder = "border-white ring-2 ring-blue-700/40 scale-105";
        pointerColor = "bg-slate-900";
      } else if (!isAvailable) {
        pinBg = "bg-slate-400";
        pinBorder = "border-slate-200";
        pointerColor = "bg-slate-400";
      }

      const officialLabel =
        listing.officialMeta?.feeStatus === "Free" ? "Free" : "Public";

      const badgeContent = isOfficial
        ? `<span class="w-4 h-4 rounded bg-white/20 flex items-center justify-center font-semibold text-[10px]">P</span><span>${escapeHtml(officialLabel)}</span>`
        : `<span>₹${safePrice}</span><span class="text-[10px] font-normal opacity-85">/hr</span>`;

      const iconHtml = `
        <div class="custom-marker relative cursor-pointer group transition-transform duration-150 ${
          isSelected ? "scale-105 z-50" : "hover:scale-105"
        }">
          <div class="px-2.5 py-1 rounded-md ${pinBg} ${pinBorder} border shadow-sm text-white font-semibold text-xs flex items-center gap-1 whitespace-nowrap">
            ${badgeContent}
          </div>
          <div class="w-2 h-2 ${pointerColor} rotate-45 mx-auto -mt-1"></div>
        </div>
      `;

      const customIcon = L.divIcon({
        className: "leaflet-custom-pin",
        html: iconHtml,
        iconSize: isOfficial ? [86, 36] : [72, 36],
        iconAnchor: isOfficial ? [43, 32] : [36, 32]
      });

      const marker = L.marker([listing.lat, listing.lng], {
        icon: customIcon,
        zIndexOffset: isSelected ? 1000 : 100
      });

      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectListing(listing);
      });

      marker.addTo(markersLayerRef.current);
    });
  }, [listings, selectedListing, onSelectListing]);

  // Center on selected listing
  useEffect(() => {
    if (selectedListing && mapInstanceRef.current && !activeRoute) {
      mapInstanceRef.current.panTo([selectedListing.lat, selectedListing.lng], {
        animate: true,
        duration: 0.6
      });
    }
  }, [selectedListing, activeRoute]);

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
    const originType = isValidCoordinate(userLocation?.lat, userLocation?.lng) ? "GPS" : "Search";
    const fallbackRoute = {
      listingId: selectedListing.id,
      distanceKm: straightKm,
      durationMinutes: straightEtaMin,
      originType,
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
        listingId: selectedListing.id,
        originType
      });
      return;
    }

    // Immediate zero-latency direct line + estimate before OSRM resolves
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
            listingId: selectedListing.id,
            originType
          });
        }
      } catch {
        // Keep clean geodesic dashed fallback if offline or throttled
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

  // Render Route Polyline on Map (Turn-by-Turn activeRoute or Live Selection Route)
  useEffect(() => {
    if (!mapInstanceRef.current || !routeLayerRef.current) return;
    routeLayerRef.current.clearLayers();

    if (activeRoute && activeRoute.leafletCoords && activeRoute.leafletCoords.length > 0) {
      const underlay = L.polyline(activeRoute.leafletCoords, {
        color: "#0F172A",
        weight: 6,
        opacity: 0.18,
        lineCap: "round",
        lineJoin: "round"
      }).addTo(routeLayerRef.current);

      const mainLine = L.polyline(activeRoute.leafletCoords, {
        color: "#1D4ED8",
        weight: 4,
        opacity: 0.95,
        lineCap: "round",
        lineJoin: "round"
      }).addTo(routeLayerRef.current);

      underlay.bringToBack();
      mapInstanceRef.current.fitBounds(mainLine.getBounds(), {
        padding: [60, 60]
      });
      return;
    }

    if (selectionRoute && selectionRoute.leafletCoords && selectionRoute.leafletCoords.length > 0) {
      const coords = selectionRoute.leafletCoords;
      L.polyline(coords, {
        color: "#1D4ED8",
        weight: selectionRoute.isStreetRoute ? 4 : 3,
        opacity: selectionRoute.isStreetRoute ? 0.9 : 0.78,
        dashArray: selectionRoute.isStreetRoute ? undefined : "6, 8",
        lineCap: "round",
        lineJoin: "round",
        interactive: false
      }).addTo(routeLayerRef.current);

      // Subtle anchor dots at route endpoints
      const startPt = coords[0];
      const endPt = coords[coords.length - 1];
      [startPt, endPt].forEach((pt) => {
        L.circleMarker(pt, {
          radius: 4.5,
          color: "#1D4ED8",
          weight: 2,
          fillColor: "#FFFFFF",
          fillOpacity: 1,
          interactive: false
        }).addTo(routeLayerRef.current);
      });
    }
  }, [activeRoute, selectionRoute]);

  // Calculate Route handler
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
    if (routeLayerRef.current) routeLayerRef.current.clearLayers();
    if (onClearRoute) onClearRoute();
  };

  // Nearby POIs Scanner (EV Chargers & Petrol Pumps)
  const handleScanPoi = async (category) => {
    if (!mapInstanceRef.current || !poiLayerRef.current) return;

    if (nearbyPoiType === category) {
      // Toggle off
      poiLayerRef.current.clearLayers();
      setNearbyPoiType(null);
      return;
    }

    const center = searchCoords || userLocation || { lat: 19.0760, lng: 72.8777 };
    if (!isValidCoordinate(center?.lat, center?.lng)) return;
    try {
      enforceActionCooldown("poi_scan", 2500);
    } catch {
      return;
    }
    setIsScanningPoi(true);
    setNearbyPoiType(category);
    poiLayerRef.current.clearLayers();

    try {
      const res = await atlasMaps.getNearbyPlaces(center.lat, center.lng, category, 3000);
      const isEv = category === "ev_charging_stations";

      res.places.forEach((p) => {
        if (!isValidCoordinate(p?.latitude, p?.longitude)) return;
        const safeName = escapeHtml(p.name || "Nearby Place");
        const safeDistance = escapeHtml(String(p.distance_km ?? ""));
        const iconHtml = `
          <div class="px-2 py-1 rounded-md shadow-sm border border-white text-white font-medium text-[10px] flex items-center gap-1 ${
            isEv ? "bg-slate-900" : "bg-amber-700"
          }">
            <span>${isEv ? "EV" : "Fuel"}</span>
            <span class="truncate max-w-[90px]">${safeName}</span>
          </div>
        `;
        const icon = L.divIcon({
          className: "poi-custom-marker",
          html: iconHtml,
          iconSize: [110, 24],
          iconAnchor: [55, 12]
        });

        L.marker([p.latitude, p.longitude], { icon })
          .bindTooltip(`<b>${safeName}</b><br/>${safeDistance} km away`, { direction: "top" })
          .addTo(poiLayerRef.current);
      });
    } catch {
      // Rate-limit or transient POI lookup failure handled safely
    } finally {
      setIsScanningPoi(false);
    }
  };

  return (
    <div className="relative z-0 w-full h-full min-h-[500px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex flex-col">
      {/* Map Container */}
      <div ref={mapContainerRef} className="w-full h-full min-h-[500px] flex-1 z-0" />

      {/* Top Bar Controls: Styles, POI Scanners & GPS */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: Segmented Map Style Switcher & POI Tools */}
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          {/* Segmented Layer Switcher (Streets, Minimal, Satellite) */}
          <div
            role="group"
            aria-label="Map layer"
            className="bg-white p-0.5 rounded-lg border border-slate-200 shadow-sm inline-flex items-center text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => handleStyleChange("voyager")}
              className={`px-2.5 py-1 rounded-md transition-colors duration-150 cursor-pointer ${
                currentStyle === "voyager"
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:text-[#0F172A] hover:bg-slate-50"
              }`}
            >
              Streets
            </button>
            <button
              type="button"
              onClick={() => handleStyleChange("minimal")}
              className={`px-2.5 py-1 rounded-md transition-colors duration-150 cursor-pointer ${
                currentStyle === "minimal"
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:text-[#0F172A] hover:bg-slate-50"
              }`}
            >
              Minimal
            </button>
            <button
              type="button"
              onClick={() => handleStyleChange("satellite")}
              className={`px-2.5 py-1 rounded-md transition-colors duration-150 cursor-pointer ${
                currentStyle === "satellite"
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:text-[#0F172A] hover:bg-slate-50"
              }`}
            >
              Satellite
            </button>
          </div>

          {/* Hexagonal Spatial Grid Toggle Chip */}
          <button
            type="button"
            onClick={() => setShowHexGrid((prev) => !prev)}
            aria-pressed={showHexGrid}
            title="Toggle hexagonal spatial search grid overlay"
            className={`px-2.5 py-1.5 rounded-lg shadow-sm text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer border ${
              showHexGrid
                ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
            }`}
          >
            <Hexagon className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Hex Grid</span>
          </button>

          {/* Compact Search Radius Selector (2 km / 5 km / 10 km) */}
          {typeof onRadiusChange === "function" && (
            <div
              role="group"
              aria-label="Map search radius"
              className="bg-white p-0.5 rounded-lg border border-slate-200 shadow-sm inline-flex items-center text-xs font-medium"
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

          {/* EV Charging Scanner */}
          <button
            onClick={() => handleScanPoi("ev_charging_stations")}
            disabled={isScanningPoi}
            className={`px-2.5 py-1.5 rounded-lg shadow-sm text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer border ${
              nearbyPoiType === "ev_charging_stations"
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
            }`}
            title="Scan EV Charging Stations within 3km"
          >
            <Zap
              className={`w-4 h-4 ${nearbyPoiType === "ev_charging_stations" ? "text-amber-300" : "text-slate-600"}`}
              strokeWidth={1.75}
            />
            <span>EV Stations</span>
          </button>

          {/* Petrol Pumps Scanner */}
          <button
            onClick={() => handleScanPoi("fuel_stations")}
            disabled={isScanningPoi}
            className={`px-2.5 py-1.5 rounded-lg shadow-sm text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer border ${
              nearbyPoiType === "fuel_stations"
                ? "bg-amber-700 text-white border-amber-700"
                : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
            }`}
            title="Scan Petrol Pumps within 3km"
          >
            <Fuel
              className={`w-4 h-4 ${nearbyPoiType === "fuel_stations" ? "text-white" : "text-slate-600"}`}
              strokeWidth={1.75}
            />
            <span>Petrol Pumps</span>
          </button>
        </div>

        {/* Right: GPS */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            onClick={onLocateUser}
            className="p-2 bg-white hover:bg-slate-50 text-slate-700 hover:text-blue-700 rounded-lg shadow-sm border border-slate-200 transition-colors duration-150 cursor-pointer"
            title="Locate My Position (GPS)"
          >
            <LocateFixed className="w-4 h-4 text-blue-700" strokeWidth={1.75} />
          </button>
        </div>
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
              onClick={() => setClickedAddress(null)}
              className="p-1 text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Active In-App Route Banner / Drawer Overlay */}
      {activeRoute && (
        <div className="absolute bottom-4 left-4 right-4 md:left-6 md:right-auto md:w-[400px] z-30 bg-slate-900 text-white rounded-xl p-4 shadow-md border border-slate-700 space-y-3">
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
              onClick={handleCloseRoute}
              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors duration-150 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          {/* Metrics Grid */}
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

          {/* Profile Switcher */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 font-medium text-xs">Travel mode</span>
            <div className="flex gap-1 bg-slate-800 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => handleProfileSwitch("driving")}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition-colors duration-150 cursor-pointer ${
                  routeProfile === "driving"
                    ? "bg-blue-700 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Car className="w-4 h-4" strokeWidth={1.75} />
                <span>Car</span>
              </button>
              <button
                type="button"
                onClick={() => handleProfileSwitch("cycling")}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition-colors duration-150 cursor-pointer ${
                  routeProfile === "cycling"
                    ? "bg-blue-700 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Bike className="w-4 h-4" strokeWidth={1.75} />
                <span>Bike</span>
              </button>
              <button
                type="button"
                onClick={() => handleProfileSwitch("walking")}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition-colors duration-150 cursor-pointer ${
                  routeProfile === "walking"
                    ? "bg-blue-700 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Footprints className="w-4 h-4" strokeWidth={1.75} />
                <span>Walk</span>
              </button>
            </div>
          </div>

          {/* Turn-by-Turn Maneuvers Drawer */}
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

      {/* Compact Floating Bottom-Left Route & Selection HUD Pill (When turn-by-turn drawer is closed) */}
      {selectedListing && !activeRoute && (
        <div className="absolute bottom-3 left-3 right-14 sm:right-auto sm:max-w-[540px] z-20 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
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
                    ? "bg-amber-50 border-amber-300 text-amber-700"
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
