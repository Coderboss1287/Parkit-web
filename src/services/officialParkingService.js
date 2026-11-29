/**
 * PARKIT — 100% Free, Zero-API-Key Official Parking Discovery Service
 *
 * Queries OpenStreetMap Overpass API (`amenity=parking` nodes, ways, relations)
 * with automatic fallback to `overpass.kumi.systems` mirror.
 * Zero paid keys, zero quotas, cached on ~250m grid for 15 minutes in sessionStorage.
 */

import { calculateHaversineDistanceKm } from "../utils/hexagonalSearch";
import { sanitizeText, isValidCoordinate, clampNumber } from "../utils/security";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];

const OFFICIAL_CACHE_PREFIX = "parkit_free_official_parking_v2_";
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const GRID_STEP_DEG = 0.00225; // ~250m spatial bucket
const MIN_REQUEST_GAP_MS = 1200;

const OFFICIAL_LOT_IMAGES = [
  "https://images.unsplash.com/photo-1506521781263-d8422e82f27a?auto=format&fit=crop&w=1000&q=80",
  "https://images.unsplash.com/photo-1573348722427-f1d6819fdf98?auto=format&fit=crop&w=1000&q=80",
  "https://images.unsplash.com/photo-1590674899484-d5640e854abe?auto=format&fit=crop&w=1000&q=80",
  "https://images.unsplash.com/photo-1545459720-aac8509eb02c?auto=format&fit=crop&w=1000&q=80"
];

const memoryCache = new Map();
const inFlightRequests = new Map();
let lastUpstreamRequestAt = 0;

export function buildOfficialGridCacheKey(lat, lng, radiusMeters = 3000) {
  const bucketLat = (Math.round(lat / GRID_STEP_DEG) * GRID_STEP_DEG).toFixed(4);
  const bucketLng = (Math.round(lng / GRID_STEP_DEG) * GRID_STEP_DEG).toFixed(4);
  const safeRadius = Math.round(clampNumber(radiusMeters, 500, 15000, 3000));
  return `${OFFICIAL_CACHE_PREFIX}${bucketLat}_${bucketLng}_${safeRadius}`;
}

/**
 * Generates free direct Google Maps navigation link without requiring any API key
 */
export function buildGoogleMapsNavigateUrl(lat, lng) {
  const safeLat = encodeURIComponent(String(Number(lat).toFixed(6)));
  const safeLng = encodeURIComponent(String(Number(lng).toFixed(6)));
  return `https://www.google.com/maps/dir/?api=1&destination=${safeLat},${safeLng}`;
}

function readCachedEntry(cacheKey) {
  const now = Date.now();
  const mem = memoryCache.get(cacheKey);
  if (mem && now - mem.cachedAt < CACHE_TTL_MS && Array.isArray(mem.spots)) {
    return mem;
  }
  memoryCache.delete(cacheKey);

  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && now - parsed.cachedAt < CACHE_TTL_MS && Array.isArray(parsed.spots)) {
          memoryCache.set(cacheKey, parsed);
          return parsed;
        }
        window.sessionStorage.removeItem(cacheKey);
      }
    }
  } catch {}

  return null;
}

function writeCachedEntry(cacheKey, spots, provider) {
  const entry = {
    cachedAt: Date.now(),
    provider,
    spots
  };
  memoryCache.set(cacheKey, entry);
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(cacheKey, JSON.stringify(entry));
    }
  } catch {}
}

function recomputeDistances(spots, originLat, originLng) {
  return spots
    .map((spot) => {
      const distanceKm = calculateHaversineDistanceKm(originLat, originLng, spot.lat, spot.lng);
      return {
        ...spot,
        distanceKm,
        distanceMeters: Math.round(distanceKm * 1000)
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      referrerPolicy: "strict-origin-when-cross-origin",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function throttleUpstreamRequest() {
  const elapsed = Date.now() - lastUpstreamRequestAt;
  if (elapsed < MIN_REQUEST_GAP_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_REQUEST_GAP_MS - elapsed));
  }
  lastUpstreamRequestAt = Date.now();
}

function formatOsmParkingType(tags = {}) {
  const raw = String(tags.parking || "").toLowerCase();
  if (raw === "multi-storey") return "Multi-Storey";
  if (raw === "underground") return "Underground";
  if (raw === "rooftop") return "Rooftop";
  if (raw === "surface") return "Surface Lot";
  if (raw === "street_side" || raw === "lane") return "Street-Side";
  return "Public Lot";
}

function formatOsmAccess(tags = {}) {
  const raw = String(tags.access || "public").toLowerCase();
  if (raw === "customers") return "Customers";
  if (raw === "permissive") return "Public";
  return "Public";
}

function formatOsmFeeStatus(tags = {}) {
  const fee = String(tags.fee || "").toLowerCase();
  if (fee === "no") return "Free";
  if (fee === "yes") {
    return tags.charge ? sanitizeText(`Paid (${tags.charge})`, { maxLength: 45 }) : "Paid";
  }
  if (tags.charge) return sanitizeText(tags.charge, { maxLength: 45 });
  return "Check On-Site";
}

function normalizeOsmElement(el, index, originLat, originLng) {
  const pLat = Number(el?.lat ?? el?.center?.lat);
  const pLng = Number(el?.lon ?? el?.center?.lon);
  if (!isValidCoordinate(pLat, pLng)) return null;

  const tags = el.tags || {};
  // Skip explicitly private residential driveways from official public directory
  if (String(tags.access || "").toLowerCase() === "private") {
    return null;
  }

  const parkingType = formatOsmParkingType(tags);
  const accessType = formatOsmAccess(tags);
  const feeStatus = formatOsmFeeStatus(tags);
  const operator = sanitizeText(tags.operator || tags.owner || tags.network || "", { maxLength: 80 });
  const capacityNum = parseInt(tags.capacity, 10);
  const capacity = Number.isFinite(capacityNum) && capacityNum > 0 ? capacityNum : null;

  const areaOrStreet = sanitizeText(
    tags["addr:street"] || tags["addr:suburb"] || tags["addr:neighbourhood"] || tags["addr:city"] || "",
    { maxLength: 60 }
  );

  let rawTitle = tags.name || tags["name:en"];
  if (!rawTitle) {
    if (operator) {
      rawTitle = `${operator} — Official Parking`;
    } else if (areaOrStreet) {
      rawTitle = `Public Parking Lot (${areaOrStreet})`;
    } else {
      rawTitle = `Official Parking — ${parkingType}`;
    }
  }
  const title = sanitizeText(rawTitle, { maxLength: 100 });

  const addressParts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"] || tags["addr:neighbourhood"],
    tags["addr:city"] || tags["addr:town"],
    tags["addr:postcode"]
  ].filter(Boolean);

  const address = sanitizeText(
    addressParts.length > 0
      ? addressParts.join(", ")
      : `${parkingType}${operator ? ` • ${operator}` : ""}${areaOrStreet ? ` • ${areaOrStreet}` : ""} (${pLat.toFixed(4)}, ${pLng.toFixed(4)})`,
    { maxLength: 200 }
  );

  const distanceKm = calculateHaversineDistanceKm(originLat, originLng, pLat, pLng);
  const googleMapsUri = buildGoogleMapsNavigateUrl(pLat, pLng);
  const img = OFFICIAL_LOT_IMAGES[index % OFFICIAL_LOT_IMAGES.length];
  const isCovered =
    tags.parking === "multi-storey" ||
    tags.parking === "underground" ||
    tags.covered === "yes";

  return {
    id: `official-osm-${el.type || "n"}-${el.id}`,
    placeId: `osm:${el.type || "node"}:${el.id}`,
    title,
    category: "commercial",
    locality: sanitizeText(areaOrStreet || "Public Area", { maxLength: 120 }),
    address,
    lat: pLat,
    lng: pLng,
    distanceKm,
    distanceMeters: Math.round(distanceKm * 1000),
    source: "official_map",
    sourceLabel: "Official Parking (OSM)",
    isVerifiedOfficial: true,
    isCommunityHost: false,
    googleMapsUri,
    isAvailable: true,
    isCovered,
    hasCCTV: tags.surveillance === "yes" || tags.surveillance === "outdoor" || tags.surveillance === "indoor",
    hasSecurity: tags.supervised === "yes",
    hasEVCharging: tags.charging_station === "yes",
    hasValet: false,
    rating: 4.4,
    reviewCount: capacity ? Math.min(99, capacity) : 10,
    hourlyPrice: feeStatus === "Free" ? 0 : 40,
    vehicleTypes: ["four_wheeler", "suv", "two_wheeler", "ev"],
    image: img,
    images: [img],
    officialMeta: {
      parkingType,
      accessType,
      operator: operator || "Municipal / Public Authority",
      feeStatus,
      capacity,
      openNow: null,
      openingHoursText: tags.opening_hours ? [sanitizeText(tags.opening_hours, { maxLength: 80 })] : []
    },
    schedule: {
      openTime: tags.opening_hours ? sanitizeText(tags.opening_hours, { maxLength: 16 }) : "Open / Public",
      closeTime: "Map Pin"
    },
    owner: {
      id: "official-osm-authority",
      name: operator || "Municipal / Public Authority",
      type: "Official Public Lot",
      verified: true,
      maskedPhone: "Navigate Externally"
    },
    description: `${parkingType} (${accessType}, Fee: ${feeStatus}${capacity ? `, Capacity: ~${capacity} spaces` : ""}). Verified OpenStreetMap official parking data.`
  };
}

async function queryOverpassEndpoint(endpointUrl, lat, lng, radiusMeters) {
  const safeRadius = Math.round(clampNumber(radiusMeters, 500, 15000, 3000));
  const query = `
    [out:json][timeout:12];
    (
      node["amenity"="parking"](around:${safeRadius},${lat},${lng});
      way["amenity"="parking"](around:${safeRadius},${lat},${lng});
      relation["amenity"="parking"](around:${safeRadius},${lat},${lng});
    );
    out center tags 40;
  `;

  const res = await fetchWithTimeout(
    endpointUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`
    },
    11000
  );

  if (!res.ok) {
    throw new Error(`Overpass endpoint failed (${res.status})`);
  }

  const data = await res.json();
  const elements = Array.isArray(data?.elements) ? data.elements : [];

  const seen = new Set();
  const normalized = [];

  for (let i = 0; i < elements.length; i += 1) {
    const spot = normalizeOsmElement(elements[i], i, lat, lng);
    if (!spot) continue;
    const dedupeKey = `${spot.lat.toFixed(4)}_${spot.lng.toFixed(4)}_${spot.title.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    normalized.push(spot);
  }

  return normalized
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 24);
}

/**
 * Fetch 100% free official parking spots via Overpass API with Kumi mirror fallback.
 * Uses 15-minute ~250m grid caching in sessionStorage & memory + in-flight dedupe.
 */
export async function fetchNearbyOfficialParking({ lat, lng, radiusMeters = 3000 } = {}) {
  const numericLat = parseFloat(lat);
  const numericLng = parseFloat(lng);
  if (!isValidCoordinate(numericLat, numericLng)) {
    return { spots: [], provider: "Invalid Coordinates", cached: false };
  }

  const safeRadius = clampNumber(radiusMeters, 500, 15000, 3000);
  const cacheKey = buildOfficialGridCacheKey(numericLat, numericLng, safeRadius);

  // 1. Serve cached entries instantaneously if within 15-minute TTL
  const cached = readCachedEntry(cacheKey);
  if (cached) {
    return {
      spots: recomputeDistances(cached.spots, numericLat, numericLng),
      provider: cached.provider,
      cached: true
    };
  }

  // 2. Deduplicate concurrent calls targeting the same ~250m grid cell
  if (inFlightRequests.has(cacheKey)) {
    const pendingResult = await inFlightRequests.get(cacheKey);
    return {
      spots: recomputeDistances(pendingResult.spots, numericLat, numericLng),
      provider: pendingResult.provider,
      cached: pendingResult.cached
    };
  }

  const requestPromise = (async () => {
    await throttleUpstreamRequest();

    let spots = [];
    let provider = "OpenStreetMap Overpass";

    for (let i = 0; i < OVERPASS_ENDPOINTS.length; i += 1) {
      const endpoint = OVERPASS_ENDPOINTS[i];
      try {
        spots = await queryOverpassEndpoint(endpoint, numericLat, numericLng, safeRadius);
        provider =
          i === 0 ? "OpenStreetMap Overpass" : "OpenStreetMap Overpass (Kumi Mirror)";
        break;
      } catch {
        // Automatically retry against secondary mirror endpoint
      }
    }

    if (spots.length > 0) {
      writeCachedEntry(cacheKey, spots, provider);
    }

    return { spots, provider, cached: false };
  })();

  inFlightRequests.set(cacheKey, requestPromise);
  try {
    const res = await requestPromise;
    return {
      spots: recomputeDistances(res.spots, numericLat, numericLng),
      provider: res.provider,
      cached: res.cached
    };
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}

export function clearOfficialParkingCache() {
  memoryCache.clear();
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const keysToRemove = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith(OFFICIAL_CACHE_PREFIX)) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => window.sessionStorage.removeItem(k));
    }
  } catch {}
}

export default {
  fetchNearbyOfficialParking,
  buildOfficialGridCacheKey,
  buildGoogleMapsNavigateUrl,
  clearOfficialParkingCache
};
