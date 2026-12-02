/**
 * PARKIT — Pan-India Geocoding & Location Autocomplete Service (100% Free)
 *
 * Primary: OpenStreetMap Nominatim (countrycodes=in, addressdetails=1, limit=6)
 * Fallback: Photon Komoot (India bias lat=20.5937, lon=78.9629, strictly filtered to countrycode === 'IN')
 * Supports Indian cities, localities, landmarks, stations, and 6-digit PIN codes.
 */

import { sanitizeText, isValidCoordinate } from "../utils/security";

const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const PHOTON_API_URL = "https://photon.komoot.io/api/";

export const INDIA_CENTER = { lat: 20.5937, lng: 78.9629 };
export const AUTOCOMPLETE_DEBOUNCE_MS = 350;

const GEOCODE_CACHE_TTL_MS = 5 * 60 * 1000;
const geocodeCache = new Map();
let lastNominatimCallAt = 0;

function isWithinIndiaBounds(lat, lng) {
  return (
    isValidCoordinate(lat, lng) &&
    lat >= 6.0 &&
    lat <= 37.6 &&
    lng >= 68.0 &&
    lng <= 97.5
  );
}

async function fetchWithTimeout(url, externalSignal, timeoutMs = 6500) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      referrerPolicy: "strict-origin-when-cross-origin",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onAbort);
    }
  }
}

function normalizeBoundingBox(rawBox, lat, lng) {
  if (Array.isArray(rawBox) && rawBox.length === 4) {
    const nums = rawBox.map(Number);
    if (nums.every(Number.isFinite)) {
      return {
        south: nums[0],
        north: nums[1],
        west: nums[2],
        east: nums[3]
      };
    }
  }
  return {
    south: Number((lat - 0.03).toFixed(6)),
    north: Number((lat + 0.03).toFixed(6)),
    west: Number((lng - 0.03).toFixed(6)),
    east: Number((lng + 0.03).toFixed(6))
  };
}

function formatAddressLabel(parts = []) {
  const seen = new Set();
  const unique = [];
  for (const part of parts) {
    const clean = sanitizeText(part || "", { maxLength: 80 });
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }
  return unique.join(", ");
}

function normalizeNominatimItem(item, idx) {
  const lat = parseFloat(item?.lat);
  const lng = parseFloat(item?.lon);
  if (!isWithinIndiaBounds(lat, lng)) return null;

  const addr = item?.address || {};
  if (addr.country_code && String(addr.country_code).toLowerCase() !== "in") {
    return null;
  }

  const city = sanitizeText(
    addr.city ||
      addr.town ||
      addr.village ||
      addr.municipality ||
      addr.city_district ||
      addr.state_district ||
      addr.county ||
      "",
    { maxLength: 80 }
  );
  const state = sanitizeText(addr.state || "", { maxLength: 60 });
  const suburb = sanitizeText(
    addr.suburb || addr.neighbourhood || addr.locality || addr.road || "",
    { maxLength: 80 }
  );
  const postcode = sanitizeText(addr.postcode || "", { maxLength: 12 });
  const primary = sanitizeText(item?.name || suburb || city || "", { maxLength: 90 });

  const conciseLabel =
    formatAddressLabel([primary, city && city !== primary ? city : "", state, postcode]) ||
    sanitizeText(item?.display_name || "", { maxLength: 160 });

  return {
    id: `nom-${item?.place_id || idx}-${lat.toFixed(4)}_${lng.toFixed(4)}`,
    label: conciseLabel,
    displayName: sanitizeText(item?.display_name || conciseLabel, { maxLength: 200 }),
    city: city || primary || "India",
    state,
    postcode,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    boundingbox: normalizeBoundingBox(item?.boundingbox, lat, lng),
    source: "Location Directory"
  };
}

function normalizePhotonFeature(feature, idx) {
  const coords = feature?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lng = parseFloat(coords[0]);
  const lat = parseFloat(coords[1]);
  if (!isWithinIndiaBounds(lat, lng)) return null;

  const props = feature?.properties || {};
  // Strict India-only countrycode filter
  if (String(props.countrycode || "").toUpperCase() !== "IN") {
    return null;
  }

  const name = sanitizeText(props.name || "", { maxLength: 90 });
  const city = sanitizeText(props.city || props.district || props.county || "", { maxLength: 80 });
  const state = sanitizeText(props.state || "", { maxLength: 60 });
  const postcode = sanitizeText(props.postcode || "", { maxLength: 12 });
  const street = sanitizeText(props.street || props.locality || "", { maxLength: 80 });

  const label =
    formatAddressLabel([
      name || street,
      street && street !== name ? street : "",
      city && city !== name ? city : "",
      state,
      postcode
    ]) || `${lat.toFixed(4)}, ${lng.toFixed(4)}, India`;

  const extent = Array.isArray(props.extent) && props.extent.length === 4 ? props.extent : null;
  const boundingbox = extent
    ? normalizeBoundingBox([extent[3], extent[1], extent[0], extent[2]], lat, lng)
    : normalizeBoundingBox(null, lat, lng);

  return {
    id: `pho-${props.osm_id || idx}-${lat.toFixed(4)}_${lng.toFixed(4)}`,
    label,
    displayName: label,
    city: city || name || "India",
    state,
    postcode,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    boundingbox,
    source: "Location Directory"
  };
}

async function queryNominatimIndia(cleanQuery, limit, signal) {
  // Nominatim policy: respect minimum spacing
  const elapsed = Date.now() - lastNominatimCallAt;
  if (elapsed < 750) {
    await new Promise((resolve) => setTimeout(resolve, 750 - elapsed));
  }
  if (signal?.aborted) return [];
  lastNominatimCallAt = Date.now();

  const url = `${NOMINATIM_SEARCH_URL}?format=json&countrycodes=in&addressdetails=1&limit=${limit}&q=${encodeURIComponent(
    cleanQuery
  )}`;

  const res = await fetchWithTimeout(url, signal, 6500);
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) return [];

  return data.map(normalizeNominatimItem).filter(Boolean);
}

async function queryPhotonIndia(cleanQuery, limit, signal) {
  const url = `${PHOTON_API_URL}?q=${encodeURIComponent(cleanQuery)}&lat=${INDIA_CENTER.lat}&lon=${
    INDIA_CENTER.lng
  }&limit=${Math.min(10, limit + 4)}`;

  const res = await fetchWithTimeout(url, signal, 6500);
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);
  const data = await res.json();
  const features = Array.isArray(data?.features) ? data.features : [];

  return features
    .map(normalizePhotonFeature)
    .filter(Boolean)
    .slice(0, limit);
}

/**
 * Pan-India autocomplete & forward geocoding supporting any Indian city, locality,
 * landmark, station, or 6-digit Indian PIN code.
 */
export async function searchIndiaLocations(query, { signal, limit = 6 } = {}) {
  const cleanQuery = sanitizeText(query, { maxLength: 160 });
  if (!cleanQuery || cleanQuery.length < 2) return [];

  const cacheKey = `${cleanQuery.toLowerCase()}::${limit}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < GEOCODE_CACHE_TTL_MS) {
    return cached.results;
  }

  let results = [];

  // 1. Primary: Nominatim India-bounded search
  try {
    results = await queryNominatimIndia(cleanQuery, limit, signal);
  } catch (err) {
    if (err?.name === "AbortError") throw err;
  }

  // 2. Fallback: Photon with strict countrycode === 'IN' filter
  if (results.length === 0 && !signal?.aborted) {
    try {
      results = await queryPhotonIndia(cleanQuery, limit, signal);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
    }
  }

  if (results.length > 0) {
    geocodeCache.set(cacheKey, { cachedAt: Date.now(), results });
  }

  return results;
}

/**
 * Reverse geocode coordinates anywhere in India to a crisp City / Locality label
 */
export async function reverseGeocodeIndia(lat, lng) {
  if (!isValidCoordinate(lat, lng)) return null;
  try {
    const url = `${NOMINATIM_REVERSE_URL}?format=json&lat=${encodeURIComponent(
      String(lat)
    )}&lon=${encodeURIComponent(String(lng))}&addressdetails=1`;
    const res = await fetchWithTimeout(url, null, 6000);
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data?.address || {};
    const suburb = sanitizeText(addr.suburb || addr.neighbourhood || addr.locality || addr.road || "", {
      maxLength: 70
    });
    const city = sanitizeText(
      addr.city || addr.town || addr.village || addr.city_district || addr.state_district || "",
      { maxLength: 70 }
    );
    const state = sanitizeText(addr.state || "", { maxLength: 50 });
    const label = formatAddressLabel([suburb, city, state]) || sanitizeText(data?.display_name || "", { maxLength: 120 });
    return {
      label: label || `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`,
      city: city || suburb || "India",
      state,
      lat: Number(Number(lat).toFixed(6)),
      lng: Number(Number(lng).toFixed(6))
    };
  } catch {
    return null;
  }
}

export default {
  searchIndiaLocations,
  reverseGeocodeIndia,
  AUTOCOMPLETE_DEBOUNCE_MS,
  INDIA_CENTER
};
