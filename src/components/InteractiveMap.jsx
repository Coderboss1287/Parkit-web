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
  Info,
  Layers,
  TrainFront,
  Mountain,
  Ruler,
  Check
} from "lucide-react";
import atlasMaps, { ATLAS_MAP_STYLES } from "../services/atlasMapsClient";
import { buildGoogleMapsNavigateUrl } from "../services/officialParkingService";
import {
  escapeHtml,
  isValidCoordinate,
  clampNumber,
  enforceActionCooldown
} from "../utils/security";

const POI_CATEGORY_CONFIG = {
  ev_charging_stations: {
    label: "EV Charging",
    nounPlural: "EV stations",
    fallbackName: "EV Charging Station",
    color: "#059669",
    ring: "#10B981",
    svg: `<svg viewBox="0 0 24 24" class="w-4 h-4 text-white fill-current" aria-hidden="true"><path d="M13 2L4.5 13.5h6L9.5 22l10-12.5h-6.2L13 2z"/></svg>`
  },
  fuel_stations: {
    label: "Petrol Pump",
    nounPlural: "petrol pumps",
    fallbackName: "Petrol Pump",
    color: "#0284C7",
    ring: "#1E40AF",
    svg: `<svg viewBox="0 0 24 24" class="w-4 h-4 text-white" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17"/><path d="M15 11h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0v-7l-3-3"/><path d="M2 22h14"/><path d="M6 7h6v4H6z"/></svg>`
  },
  transit_stations: {
    label: "Transit Station",
    nounPlural: "transit stations",
    fallbackName: "Transit Station",
    color: "#1E3A8A",
    ring: "#1D4ED8",
    svg: `<svg viewBox="0 0 24 24" class="w-4 h-4 text-white" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="16" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="m8 19-2 3"/><path d="m18 22-2-3"/><circle cx="8.5" cy="15.5" r=".75"/><circle cx="15.5" cy="15.5" r=".75"/></svg>`
  }
};

function formatMetricDistance(distanceKm) {
  const numKm = Number(distanceKm);
  if (!Number.isFinite(numKm) || numKm < 0) return "Nearby";
  const meters = Math.round(numKm * 1000);
  if (meters < 1000) return `${meters} m`;
  return `${numKm.toFixed(1)} km`;
}

function calculateMeasureDistanceKm(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let totalKm = 0;
  for (let i = 1; i < points.length; i++) {
    const seg = atlasMaps.calculateHaversine(
      points[i - 1].lat,
      points[i - 1].lng,
      points[i].lat,
      points[i].lng
    );
    totalKm += Number(seg?.distanceKm || 0);
  }
  return Number(totalKm.toFixed(3));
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
  const tileOverlaysRef = useRef([]);
  const markersLayerRef = useRef(null);
  const userMarkerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const measureLayerRef = useRef(null);
  const poiLayerRef = useRef(null);
  const routeCacheRef = useRef(new Map());
  const poiAbortRef = useRef(null);
  const lastPoiCenterRef = useRef(null);
  const nearbyPoiTypeRef = useRef(null);
  const runPoiScanRef = useRef(null);
  const isMeasuringRef = useRef(false);
  const layersCloseTimerRef = useRef(null);

  // Map state
  const [currentStyle, setCurrentStyle] = useState("streets");
  const [showLabels, setShowLabels] = useState(true);
  const [layersOpen, setLayersOpen] = useState(false);
  const [layersPinned, setLayersPinned] = useState(false);
  const [showSelectionRoute, setShowSelectionRoute] = useState(true);
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measurePoints, setMeasurePoints] = useState([]);
  const [selectionRoute, setSelectionRoute] = useState(null);
  const [internalRoute, setInternalRoute] = useState(null);
  const [routeProfile, setRouteProfile] = useState("driving");
  const [isRouting, setIsRouting] = useState(false);
  const [nearbyPoiType, setNearbyPoiType] = useState(null);
  const [poiStatus, setPoiStatus] = useState(null);
  const [clickedAddress, setClickedAddress] = useState(null);

  nearbyPoiTypeRef.current = nearbyPoiType;
  isMeasuringRef.current = isMeasuring;
  const activeRoute = externalRoute || internalRoute;
  const measuredDistanceKm = calculateMeasureDistanceKm(measurePoints);

  const attachBaseLayers = (map, styleKey, labelsEnabled = showLabels) => {
    const styleObj = ATLAS_MAP_STYLES[styleKey] || ATLAS_MAP_STYLES.streets;

    if (Array.isArray(tileOverlaysRef.current)) {
      tileOverlaysRef.current.forEach((ov) => {
        if (ov) {
          ov.off?.();
          map.removeLayer?.(ov);
          ov.remove?.();
        }
      });
      tileOverlaysRef.current = [];
    }
    if (tileLayerRef.current) {
      tileLayerRef.current.off?.();
      map.removeLayer?.(tileLayerRef.current);
      tileLayerRef.current.remove?.();
      tileLayerRef.current = null;
    }

    const createResilientTileLayer = (url, opts) => {
      const layer = L.tileLayer(url, {
        ...opts,
        crossOrigin: "anonymous"
      });
      layer.on("tileerror", (ev) => {
        const tile = ev?.tile;
        if (tile && !tile.dataset.corsFallbackApplied) {
          tile.dataset.corsFallbackApplied = "1";
          tile.removeAttribute("crossorigin");
          const currentSrc = tile.src;
          if (currentSrc) tile.src = currentSrc;
        }
      });
      return layer;
    };

    const baseOpts = {
      attribution: styleObj.attribution,
      maxNativeZoom: styleObj.maxNativeZoom || 17,
      maxZoom: styleObj.maxZoom || 20,
      zIndex: 1
    };
    if (styleObj.subdomains) {
      baseOpts.subdomains = styleObj.subdomains;
    }

    tileLayerRef.current = createResilientTileLayer(styleObj.url, baseOpts).addTo(map);

    // Hybrid reference overlays (toggled cleanly by the Layers Drawer Labels checkbox)
    const overlayList = Array.isArray(styleObj.overlayUrls)
      ? styleObj.overlayUrls
      : styleObj.overlayUrl
      ? [styleObj.overlayUrl]
      : [];

    if (labelsEnabled && overlayList.length > 0) {
      const ovMaxNative = styleObj.overlayMaxNativeZoom || Math.min(styleObj.maxNativeZoom || 17, 17);
      tileOverlaysRef.current = overlayList.map((ovUrl, idx) =>
        createResilientTileLayer(ovUrl, {
          maxNativeZoom: ovMaxNative,
          maxZoom: styleObj.maxZoom || 20,
          zIndex: 2 + idx
        }).addTo(map)
      );
    }

    const container = map.getContainer();
    container.classList.remove("mode-streets", "mode-terrain", "mode-satellite", "mode-dark");
    container.classList.add(`mode-${styleObj.id || "streets"}`);

    const tilePane = map.getPane("tilePane");
    if (tilePane) {
      tilePane.style.filter = styleObj.filter && styleObj.filter !== "none" ? styleObj.filter : "";
    }
  };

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

    // Flat architectural zoom controls + clean attribution
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    measureLayerRef.current = L.layerGroup().addTo(map);
    poiLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    // Invalidate size after layout render to eliminate grey borders/gaps
    setTimeout(() => map.invalidateSize(), 150);

    // Click on map -> Add Measure point when measuring, else Reverse Geocode
    map.on("click", async (e) => {
      const { lat, lng } = e.latlng;
      if (!isValidCoordinate(lat, lng)) return;

      if (isMeasuringRef.current) {
        setMeasurePoints((prev) => [...prev, { lat: Number(lat), lng: Number(lng) }]);
        return;
      }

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
      const center = map.getCenter();
      if (!center || !isValidCoordinate(center.lat, center.lng)) return;

      if (onMapViewportChange) {
        onMapViewportChange({ lat: center.lat, lng: center.lng });
      }

      // Auto-refresh active POI layer if user panned > 2 km away from last scan center
      const activeCategory = nearbyPoiTypeRef.current;
      if (activeCategory && lastPoiCenterRef.current) {
        const movedKm = atlasMaps.calculateHaversine(
          lastPoiCenterRef.current.lat,
          lastPoiCenterRef.current.lng,
          center.lat,
          center.lng
        )?.distanceKm;
        if (Number.isFinite(movedKm) && movedKm > 2) {
          runPoiScanRef.current?.(activeCategory, { lat: center.lat, lng: center.lng });
        }
      }
    });

    return () => {
      poiAbortRef.current?.abort();
      if (layersCloseTimerRef.current) clearTimeout(layersCloseTimerRef.current);
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      tileOverlaysRef.current = [];
    };
  }, []);

  // Reactive base + reference layer remount whenever map mode or Labels toggle changes
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    attachBaseLayers(mapInstanceRef.current, currentStyle, showLabels);
  }, [currentStyle, showLabels]);

  // Tile layer switcher across Streets (Default), Terrain, Satellite, and Dark
  const handleStyleChange = (styleKey) => {
    setCurrentStyle(styleKey);
  };

  const handleToggleLabels = (nextShowLabels) => {
    setShowLabels(Boolean(nextShowLabels));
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
        <div class="relative flex items-center justify-center w-8 h-8 pointer-events-none">
          <span class="absolute w-7 h-7 rounded-full bg-[#2563EB]/25 animate-ping"></span>
          <span class="relative w-4 h-4 rounded-full bg-[#2563EB] ${isLive ? "ring-4 ring-[#2563EB]/25" : "ring-4 ring-[#2563EB]/15"} border-2 border-white shadow-sm flex items-center justify-center">
            <span class="w-1.5 h-1.5 rounded-full bg-white"></span>
          </span>
        </div>
      `,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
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

      let pinBg = "bg-white text-[#0F172A] border-[#CBD5E1]";
      let pointerColor = "bg-white border-r border-b border-[#CBD5E1]";

      if (isSelected) {
        pinBg = "bg-[#1D4ED8] text-white border-[#1D4ED8] ring-2 ring-[#1D4ED8]/25 scale-105";
        pointerColor = "bg-[#1D4ED8]";
      } else if (!isAvailable) {
        pinBg = "bg-slate-100 text-slate-400 border-slate-200";
        pointerColor = "bg-slate-100 border-r border-b border-slate-200";
      }

      const officialLabel =
        listing.officialMeta?.feeStatus === "Free" ? "Free" : "Public";

      const officialBadgeBg = isSelected
        ? "bg-white/20 text-white"
        : "bg-[#059669] text-white";

      const badgeContent = isOfficial
        ? `<span class="w-4 h-4 rounded ${officialBadgeBg} flex items-center justify-center font-semibold text-[10px]">P</span><span>${escapeHtml(officialLabel)}</span>`
        : `<span>₹${safePrice}</span><span class="text-[10px] font-normal ${isSelected ? "opacity-90" : "text-slate-500"}">/hr</span>`;

      const iconHtml = `
        <div class="custom-marker relative cursor-pointer group transition-transform duration-150 ${
          isSelected ? "scale-105 z-50" : "hover:scale-105"
        }">
          <div class="px-2.5 py-1 rounded-md ${pinBg} border shadow-sm font-semibold text-xs flex items-center gap-1 whitespace-nowrap">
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

  // Render Route Polyline on Map (Google-Maps solid #1D4ED8 route with #93C5FD casing)
  useEffect(() => {
    if (!mapInstanceRef.current || !routeLayerRef.current) return;
    routeLayerRef.current.clearLayers();

    const drawCasedRoute = (coords, interactive = false) => {
      const casing = L.polyline(coords, {
        color: "#93C5FD",
        weight: 8,
        opacity: 0.78,
        lineCap: "round",
        lineJoin: "round",
        interactive
      }).addTo(routeLayerRef.current);

      const mainLine = L.polyline(coords, {
        color: "#1D4ED8",
        weight: 4.5,
        opacity: 0.98,
        lineCap: "round",
        lineJoin: "round",
        interactive
      }).addTo(routeLayerRef.current);

      casing.bringToBack();
      return mainLine;
    };

    if (activeRoute && activeRoute.leafletCoords && activeRoute.leafletCoords.length > 0) {
      const mainLine = drawCasedRoute(activeRoute.leafletCoords, true);
      mapInstanceRef.current.fitBounds(mainLine.getBounds(), {
        padding: [60, 60]
      });
      return;
    }

    if (selectionRoute && showSelectionRoute && selectionRoute.leafletCoords && selectionRoute.leafletCoords.length > 0) {
      const coords = selectionRoute.leafletCoords;
      drawCasedRoute(coords, false);

      // Subtle anchor dots at route endpoints
      const startPt = coords[0];
      const endPt = coords[coords.length - 1];
      [startPt, endPt].forEach((pt) => {
        L.circleMarker(pt, {
          radius: 4.5,
          color: "#1D4ED8",
          weight: 2.5,
          fillColor: "#FFFFFF",
          fillOpacity: 1,
          interactive: false
        }).addTo(routeLayerRef.current);
      });
    }
  }, [activeRoute, selectionRoute, showSelectionRoute]);

  // Interactive Measure Distance Ruler Layer
  useEffect(() => {
    if (!mapInstanceRef.current || !measureLayerRef.current) return;
    measureLayerRef.current.clearLayers();

    if (!Array.isArray(measurePoints) || measurePoints.length === 0) return;

    const coords = measurePoints.map((pt) => [pt.lat, pt.lng]);
    if (coords.length >= 2) {
      L.polyline(coords, {
        color: "#1D4ED8",
        weight: 3,
        opacity: 0.9,
        dashArray: "6, 6",
        lineCap: "round",
        lineJoin: "round",
        interactive: false
      }).addTo(measureLayerRef.current);
    }

    measurePoints.forEach((pt, idx) => {
      L.circleMarker([pt.lat, pt.lng], {
        radius: 5,
        color: "#1D4ED8",
        weight: 2.5,
        fillColor: "#FFFFFF",
        fillOpacity: 1,
        interactive: false
      })
        .bindTooltip(idx === 0 ? "Start" : idx === measurePoints.length - 1 ? formatMetricDistance(measuredDistanceKm) : `Pt ${idx + 1}`, {
          direction: "top",
          offset: [0, -6]
        })
        .addTo(measureLayerRef.current);
    });
  }, [measurePoints, measuredDistanceKm]);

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

  // Nearby POIs Scanner (EV Chargers & Petrol Pumps with nwr Overpass + pan refresh + fallback)
  const runPoiScan = async (category, explicitCenter = null) => {
    if (!mapInstanceRef.current || !poiLayerRef.current) return;

    const mapCenter = mapInstanceRef.current.getCenter?.();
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

    poiAbortRef.current?.abort();
    const controller = new AbortController();
    poiAbortRef.current = controller;

    const cfg = POI_CATEGORY_CONFIG[category] || POI_CATEGORY_CONFIG.ev_charging_stations;

    setPoiStatus({
      tone: "loading",
      category,
      text: `Loading nearby ${cfg.nounPlural}...`
    });

    try {
      const res = await atlasMaps.getNearbyPlaces(center.lat, center.lng, category, 8000, {
        signal: controller.signal
      });
      if (controller.signal.aborted || res?.aborted || !poiLayerRef.current) return;
      if (nearbyPoiTypeRef.current !== category) return;

      poiLayerRef.current.clearLayers();
      lastPoiCenterRef.current = { lat: Number(center.lat), lng: Number(center.lng) };

      const places = Array.isArray(res?.places) ? res.places : [];
      places.forEach((p) => {
        if (!isValidCoordinate(p?.latitude, p?.longitude)) return;

        const safeName = escapeHtml(p.name || cfg.fallbackName);
        const rawOperator = p.operator || p.brand || p.tags?.operator || p.tags?.brand || p.tags?.network || "";
        const safeOperator = rawOperator ? escapeHtml(rawOperator) : "";
        const safeAddress = p.address ? escapeHtml(p.address) : "";
        const safePower = p.power ? escapeHtml(p.power) : "";
        const safeDistance = escapeHtml(formatMetricDistance(p.distance_km));
        const safeNavUrl = escapeHtml(buildGoogleMapsNavigateUrl(p.latitude, p.longitude));

        const iconHtml = `
          <div
            class="w-8 h-8 rounded-full shadow-sm border-2 border-white flex items-center justify-center transition-transform duration-150 hover:scale-110"
            style="background-color:${cfg.color};box-shadow:0 0 0 1px ${cfg.ring};"
            title="${safeName}"
          >
            ${cfg.svg}
          </div>
        `;
        const icon = L.divIcon({
          className: "poi-custom-marker",
          html: iconHtml,
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        });

        const popupHtml = `
          <div class="min-w-[210px] max-w-[260px] p-0.5 font-sans text-slate-900">
            <div class="flex items-center justify-between gap-2 mb-1">
              <span style="background:${cfg.color};" class="text-[10px] font-semibold text-white px-2 py-0.5 rounded-full">${cfg.label}</span>
              <span class="text-[11px] font-semibold text-slate-600 tabular-nums">${safeDistance}</span>
            </div>
            <div class="text-xs font-bold text-slate-900 leading-snug">${safeName}</div>
            ${safeOperator ? `<div class="text-[11px] font-medium text-slate-600 mt-0.5">Operator: ${safeOperator}</div>` : ""}
            ${safePower ? `<div class="text-[11px] font-medium text-[#059669] mt-0.5">Output: ${safePower}</div>` : ""}
            ${safeAddress ? `<div class="text-[11px] text-slate-500 mt-0.5">${safeAddress}</div>` : ""}
            <div class="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-slate-200">
              <a href="${safeNavUrl}" target="_blank" rel="noopener noreferrer" style="background:#1D4ED8;color:#FFFFFF;" class="flex-1 text-center py-1 px-2 rounded-md text-[11px] font-semibold no-underline">Navigate ↗</a>
              <button type="button" data-poi-select="1" style="background:#F8FAFC;color:#0F172A;border:1px solid #CBD5E1;" class="py-1 px-2.5 rounded-md text-[11px] font-semibold cursor-pointer">Select</button>
            </div>
          </div>
        `;

        const marker = L.marker([p.latitude, p.longitude], { icon, zIndexOffset: 250 })
          .bindPopup(popupHtml, { closeButton: true, maxWidth: 280 });

        marker.on("popupopen", (ev) => {
          const root = ev.popup?.getElement?.();
          const selectBtn = root?.querySelector('[data-poi-select="1"]');
          if (!selectBtn) return;
          selectBtn.onclick = () => {
            mapInstanceRef.current?.flyTo(
              [p.latitude, p.longitude],
              Math.max(mapInstanceRef.current.getZoom(), 15),
              { duration: 0.6 }
            );
            setClickedAddress({
              lat: p.latitude,
              lng: p.longitude,
              text: p.address ? `${p.name} (${p.address})` : p.name,
              source: cfg.label,
              loading: false
            });
            marker.closePopup();
          };
        });

        marker.addTo(poiLayerRef.current);
      });

      if (places.length > 0) {
        setPoiStatus({
          tone: res.isFallback ? "fallback" : "ok",
          category,
          text: `Showing ${places.length} ${cfg.nounPlural}${res.isFallback ? " (verified local directory)" : " nearby"}`
        });
      } else {
        setPoiStatus({
          tone: "empty",
          category,
          text: `No ${cfg.nounPlural} found within 8 km`
        });
      }
    } catch {
      if (!controller.signal.aborted) {
        setPoiStatus({
          tone: "empty",
          category,
          text: `Unable to load ${cfg.nounPlural} right now`
        });
      }
    }
  };

  runPoiScanRef.current = runPoiScan;

  const handleScanPoi = (category) => {
    if (!mapInstanceRef.current || !poiLayerRef.current) return;

    if (nearbyPoiType === category) {
      poiAbortRef.current?.abort();
      poiLayerRef.current.clearLayers();
      lastPoiCenterRef.current = null;
      nearbyPoiTypeRef.current = null;
      setNearbyPoiType(null);
      setPoiStatus(null);
      return;
    }

    poiLayerRef.current.clearLayers();
    nearbyPoiTypeRef.current = category;
    setNearbyPoiType(category);
    runPoiScan(category);
  };

  return (
    <div className="relative z-0 w-full h-full min-h-[500px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex flex-col">
      {/* Map Container */}
      <div
        ref={mapContainerRef}
        className={`w-full h-full min-h-[500px] flex-1 z-0 mode-${currentStyle} ${
          isMeasuring ? "measuring-mode cursor-crosshair" : ""
        }`}
      />

      {/* Top-Left Live Status & Distance Measure Bar */}
      {(isMeasuring || measurePoints.length > 0 || (poiStatus && !clickedAddress)) && (
        <div className="absolute top-3 left-3 z-20 flex flex-col items-start gap-1.5 pointer-events-none">
          {(isMeasuring || measurePoints.length > 0) && (
            <div className="pointer-events-auto bg-white/95 backdrop-blur-sm border border-slate-200 rounded-full px-3 py-1 shadow-sm inline-flex items-center gap-2 text-[11px] font-medium text-[#0F172A]">
              <Ruler className="w-3.5 h-3.5 text-[#1D4ED8]" strokeWidth={2} />
              <span className="tabular-nums">
                {measurePoints.length === 0
                  ? "Click map to measure distance"
                  : `${measurePoints.length} pt${measurePoints.length > 1 ? "s" : ""} • ${formatMetricDistance(measuredDistanceKm)}`}
              </span>
              {measurePoints.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setMeasurePoints((prev) => prev.slice(0, -1))}
                    className="text-slate-600 hover:text-[#0F172A] px-1 cursor-pointer"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeasurePoints([])}
                    className="text-[#1D4ED8] hover:underline px-1 cursor-pointer"
                  >
                    Clear
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsMeasuring(false);
                  setMeasurePoints([]);
                }}
                className="text-slate-400 hover:text-[#0F172A] cursor-pointer ml-0.5"
                title="Close measure tool"
                aria-label="Close measure tool"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
          )}

          {poiStatus && !clickedAddress && (
            <div className="pointer-events-auto bg-white/95 backdrop-blur-sm border border-slate-200 rounded-full px-3 py-1 shadow-sm inline-flex items-center gap-2 text-[11px] font-medium text-[#0F172A]">
              <span
                className={`w-2 h-2 rounded-full flex-shrink-0 ${
                  poiStatus.tone === "loading"
                    ? "bg-[#1D4ED8] animate-pulse"
                    : POI_CATEGORY_CONFIG[poiStatus.category]?.color === "#059669"
                    ? "bg-[#059669]"
                    : POI_CATEGORY_CONFIG[poiStatus.category]?.color === "#1E3A8A"
                    ? "bg-[#1E3A8A]"
                    : "bg-[#0284C7]"
                }`}
              />
              <span>{poiStatus.text}</span>
            </div>
          )}
        </div>
      )}

      {/* Clean Google-Maps-Style Top-Right Quick Category Pills, Radius & GPS */}
      <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center justify-end gap-1.5 pointer-events-none max-w-[calc(100%-1.5rem)]">
        <div className="flex flex-wrap items-center justify-end gap-1.5 pointer-events-auto">
          {/* EV Stations Quick Pill */}
          <button
            type="button"
            onClick={() => handleScanPoi("ev_charging_stations")}
            aria-pressed={nearbyPoiType === "ev_charging_stations"}
            className={`px-2.5 py-1.5 rounded-full shadow-sm text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer border ${
              nearbyPoiType === "ev_charging_stations"
                ? "bg-[#059669] text-white border-[#059669]"
                : "bg-white/95 hover:bg-slate-50 text-slate-700 border-slate-200"
            }`}
            title="Show EV Charging Stations within 8 km"
          >
            <Zap
              className={`w-3.5 h-3.5 ${nearbyPoiType === "ev_charging_stations" ? "text-white" : "text-[#059669]"}`}
              strokeWidth={1.75}
            />
            <span>EV Stations</span>
          </button>

          {/* Petrol Pumps Quick Pill */}
          <button
            type="button"
            onClick={() => handleScanPoi("fuel_stations")}
            aria-pressed={nearbyPoiType === "fuel_stations"}
            className={`px-2.5 py-1.5 rounded-full shadow-sm text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer border ${
              nearbyPoiType === "fuel_stations"
                ? "bg-[#0284C7] text-white border-[#0284C7]"
                : "bg-white/95 hover:bg-slate-50 text-slate-700 border-slate-200"
            }`}
            title="Show Petrol Pumps within 8 km"
          >
            <Fuel
              className={`w-3.5 h-3.5 ${nearbyPoiType === "fuel_stations" ? "text-white" : "text-[#0284C7]"}`}
              strokeWidth={1.75}
            />
            <span>Petrol Pumps</span>
          </button>

          {/* Transit Stations Quick Pill */}
          <button
            type="button"
            onClick={() => handleScanPoi("transit_stations")}
            aria-pressed={nearbyPoiType === "transit_stations"}
            className={`px-2.5 py-1.5 rounded-full shadow-sm text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer border ${
              nearbyPoiType === "transit_stations"
                ? "bg-[#1E3A8A] text-white border-[#1E3A8A]"
                : "bg-white/95 hover:bg-slate-50 text-slate-700 border-slate-200"
            }`}
            title="Show Railway, Metro & Bus Stations within 8 km"
          >
            <TrainFront
              className={`w-3.5 h-3.5 ${nearbyPoiType === "transit_stations" ? "text-white" : "text-[#1E3A8A]"}`}
              strokeWidth={1.75}
            />
            <span>Transit</span>
          </button>

          {/* Compact Search Radius Selector (2 km / 5 km / 10 km) */}
          {typeof onRadiusChange === "function" && (
            <div
              role="group"
              aria-label="Map search radius"
              className="bg-white/95 p-0.5 rounded-full border border-slate-200 shadow-sm inline-flex items-center text-xs font-medium"
            >
              {[2, 5, 10].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRadiusChange(r)}
                  className={`px-2 py-1 rounded-full transition-colors duration-150 cursor-pointer tabular-nums ${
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

          {/* GPS Re-center Button */}
          <button
            type="button"
            onClick={onLocateUser}
            className="p-2 bg-white/95 hover:bg-slate-50 text-slate-700 hover:text-[#1D4ED8] rounded-full shadow-sm border border-slate-200 transition-colors duration-150 cursor-pointer"
            title="Locate My Position (GPS)"
            aria-label="Locate My Position (GPS)"
          >
            <LocateFixed className="w-4 h-4 text-[#1D4ED8]" strokeWidth={1.75} />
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
        <div className="absolute bottom-[88px] left-3 right-3 sm:bottom-3 sm:left-[92px] sm:right-auto md:w-[390px] z-30 bg-slate-900 text-white rounded-xl p-4 shadow-md border border-slate-700 space-y-3">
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

      {/* Compact Floating Route & Selection HUD Pill (Positioned cleanly beside Layers thumbnail) */}
      {selectedListing && !activeRoute && (
        <div className="absolute bottom-[88px] left-3 right-3 sm:bottom-3 sm:left-[92px] sm:right-14 sm:max-w-[520px] z-20 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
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

      {/* Bottom-Left Google-Maps-Style Layers Thumbnail Button & Expandable Drawer */}
      <div
        className="absolute bottom-3 left-3 z-30 flex flex-col items-start"
        onMouseEnter={() => {
          if (layersCloseTimerRef.current) clearTimeout(layersCloseTimerRef.current);
          setLayersOpen(true);
        }}
        onMouseLeave={() => {
          if (layersPinned) return;
          layersCloseTimerRef.current = setTimeout(() => {
            setLayersOpen(false);
          }, 180);
        }}
      >
        {(layersOpen || layersPinned) && (
          <div
            role="dialog"
            aria-label="Map layers"
            className="mb-2 w-72 max-h-[385px] overflow-y-auto bg-white border border-slate-200 rounded-2xl p-4 shadow-lg text-[#0F172A] space-y-3.5"
          >
            {/* Header */}
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Map Layers
              </span>
              <button
                type="button"
                onClick={() => {
                  setLayersPinned(false);
                  setLayersOpen(false);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close layers drawer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Section 1: Map details (2x2 Grid) */}
            <div>
              <p className="text-[11px] font-semibold text-slate-700 mb-2">Map details</p>
              <div className="grid grid-cols-2 gap-2">
                {/* EV Stations */}
                <button
                  type="button"
                  onClick={() => handleScanPoi("ev_charging_stations")}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    nearbyPoiType === "ev_charging_stations"
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center flex-shrink-0">
                    <Zap className="w-4 h-4 text-[#059669]" strokeWidth={2} />
                  </div>
                  <span className="text-xs font-medium text-[#0F172A] leading-tight">
                    EV Stations
                  </span>
                </button>

                {/* Petrol Pumps */}
                <button
                  type="button"
                  onClick={() => handleScanPoi("fuel_stations")}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    nearbyPoiType === "fuel_stations"
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center flex-shrink-0">
                    <Fuel className="w-4 h-4 text-[#0284C7]" strokeWidth={2} />
                  </div>
                  <span className="text-xs font-medium text-[#0F172A] leading-tight">
                    Petrol Pumps
                  </span>
                </button>

                {/* Transit */}
                <button
                  type="button"
                  onClick={() => handleScanPoi("transit_stations")}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    nearbyPoiType === "transit_stations"
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center flex-shrink-0">
                    <TrainFront className="w-4 h-4 text-[#1E3A8A]" strokeWidth={2} />
                  </div>
                  <span className="text-xs font-medium text-[#0F172A] leading-tight">
                    Transit
                  </span>
                </button>

                {/* Terrain */}
                <button
                  type="button"
                  onClick={() => handleStyleChange(currentStyle === "terrain" ? "streets" : "terrain")}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    currentStyle === "terrain"
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center flex-shrink-0">
                    <Mountain className="w-4 h-4 text-[#059669]" strokeWidth={2} />
                  </div>
                  <span className="text-xs font-medium text-[#0F172A] leading-tight">
                    Terrain
                  </span>
                </button>
              </div>
            </div>

            {/* Section 2: Map tools (2-Column Grid) */}
            <div className="pt-2.5 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-700 mb-2">Map tools</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsMeasuring((prev) => !prev)}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    isMeasuring
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
                    <Ruler className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2} />
                  </div>
                  <span className="text-xs font-medium text-[#0F172A] leading-tight">
                    Measure
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (showSelectionRoute && (selectionRoute || activeRoute)) {
                      setShowSelectionRoute(false);
                      handleCloseRoute();
                    } else {
                      setShowSelectionRoute(true);
                      if (!selectedListing && Array.isArray(listings) && listings.length > 0) {
                        onSelectListing?.(listings[0]);
                      }
                    }
                  }}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    showSelectionRoute && (selectionRoute || activeRoute)
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
                    <Navigation className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2} />
                  </div>
                  <span className="text-xs font-medium text-[#0F172A] leading-tight">
                    Route &amp; ETA
                  </span>
                </button>
              </div>
            </div>

            {/* Section 3: Map type (2-Column Tiles + Labels Checkbox) */}
            <div className="pt-2.5 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-700 mb-2">Map type</p>
              <div className="grid grid-cols-2 gap-2">
                {/* Default Map Tile */}
                <button
                  type="button"
                  onClick={() => handleStyleChange("streets")}
                  className={`p-1.5 rounded-xl border text-center transition-all cursor-pointer ${
                    currentStyle === "streets"
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <svg viewBox="0 0 96 48" className="w-full h-11 rounded-lg border border-slate-200 bg-[#EEF4F8]" aria-hidden="true">
                    <rect width="96" height="48" fill="#EEF4F8" />
                    <path d="M0 16 H96 M0 34 H96 M28 0 V48 M68 0 V48" stroke="#FFFFFF" strokeWidth="4" />
                    <path d="M52 20 Q66 26 78 44" stroke="#93C5FD" strokeWidth="4" fill="none" />
                    <rect x="6" y="4" width="18" height="9" rx="2" fill="#A7F3D0" />
                    <rect x="72" y="4" width="18" height="9" rx="2" fill="#A7F3D0" />
                  </svg>
                  <span className="block text-xs font-medium text-[#0F172A] mt-1">Default</span>
                </button>

                {/* Satellite Map Tile */}
                <button
                  type="button"
                  onClick={() => handleStyleChange("satellite")}
                  className={`p-1.5 rounded-xl border text-center transition-all cursor-pointer ${
                    currentStyle === "satellite"
                      ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8] bg-blue-50/40"
                      : "border-slate-200 hover:bg-slate-50 bg-white"
                  }`}
                >
                  <svg viewBox="0 0 96 48" className="w-full h-11 rounded-lg border border-slate-300 bg-[#1E3A2F]" aria-hidden="true">
                    <rect width="96" height="48" fill="#1E3A2F" />
                    <path d="M0 24 Q34 10 96 28" stroke="#334155" strokeWidth="5" fill="none" />
                    <path d="M18 0 L52 48" stroke="#475569" strokeWidth="2.5" />
                    <rect x="60" y="6" width="24" height="14" rx="2" fill="#14532D" />
                    <rect x="8" y="28" width="22" height="12" rx="2" fill="#0F172A" opacity="0.55" />
                  </svg>
                  <span className="block text-xs font-medium text-[#0F172A] mt-1">Satellite</span>
                </button>
              </div>

              {/* Labels Checkbox & Optional Night Mode */}
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={showLabels}
                    onClick={() => handleToggleLabels(!showLabels)}
                    className={`w-4 h-4 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                      showLabels
                        ? "bg-[#1D4ED8] border-[#1D4ED8] text-white"
                        : "bg-white border-slate-300 text-transparent"
                    }`}
                  >
                    <Check className="w-3 h-3" strokeWidth={3} />
                  </button>
                  <span>Labels</span>
                </label>

                <button
                  type="button"
                  onClick={() => handleStyleChange(currentStyle === "dark" ? "streets" : "dark")}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    currentStyle === "dark"
                      ? "bg-[#0F172A] text-white border-[#0F172A]"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Night mode
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Compact Thumbnail Trigger Card (Click toggles Default <-> Satellite; hover or Layers strip opens Drawer) */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-1 flex flex-col items-center w-[72px] select-none">
          <button
            type="button"
            onClick={() => handleStyleChange(currentStyle === "satellite" ? "streets" : "satellite")}
            className="relative w-full h-11 rounded-lg overflow-hidden border border-slate-200 cursor-pointer group"
            title={currentStyle === "satellite" ? "Switch to Default map" : "Switch to Satellite imagery"}
            aria-label={currentStyle === "satellite" ? "Switch to Default map" : "Switch to Satellite imagery"}
          >
            {currentStyle === "satellite" ? (
              <svg viewBox="0 0 80 48" className="w-full h-full" aria-hidden="true">
                <rect width="80" height="48" fill="#EEF4F8" />
                <path d="M0 16 H80 M0 32 H80 M24 0 V48 M56 0 V48" stroke="#FFFFFF" strokeWidth="3.5" />
                <rect x="6" y="4" width="14" height="8" rx="1.5" fill="#A7F3D0" />
                <path d="M44 20 Q56 26 66 44" stroke="#93C5FD" strokeWidth="3.5" fill="none" />
              </svg>
            ) : (
              <svg viewBox="0 0 80 48" className="w-full h-full" aria-hidden="true">
                <rect width="80" height="48" fill="#1E3A2F" />
                <path d="M0 24 Q30 12 80 28" stroke="#334155" strokeWidth="4.5" fill="none" />
                <path d="M16 0 L48 48" stroke="#475569" strokeWidth="2.5" />
                <rect x="48" y="6" width="22" height="12" rx="1.5" fill="#14532D" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const nextPinned = !(layersPinned || layersOpen);
              setLayersPinned(nextPinned);
              setLayersOpen(nextPinned);
            }}
            className="w-full mt-1 py-0.5 rounded-md text-[11px] font-semibold text-[#0F172A] hover:bg-slate-100 inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
            aria-expanded={layersOpen || layersPinned}
          >
            <Layers className="w-3 h-3 text-[#1D4ED8]" strokeWidth={2} />
            <span>Layers</span>
          </button>
        </div>
      </div>
    </div>
  );
}
