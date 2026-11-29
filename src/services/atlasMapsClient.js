/**
 * ATLAS MAPS API — Unified Geospatial Client SDK (Hybrid Dual-Mode Engine)
 *
 * Mode 1 (Primary): Direct calls to ATLAS MAPS API FastAPI Backend (port 8000)
 *                   using X-API-Key header authentication.
 * Mode 2 (Automatic Fallback): If the backend is unavailable or offline,
 *                   automatically falls back to upstream open geospatial APIs
 *                   (Nominatim, Project OSRM, Overpass API) and client-side
 *                   IUGG Haversine math so PARKIT NEVER breaks.
 */

import {
  sanitizeText,
  isValidCoordinate,
  isAllowedBackendOrigin
} from "../utils/security";

const DEFAULT_API_URL = isAllowedBackendOrigin(import.meta.env.VITE_ATLAS_API_URL)
  ? import.meta.env.VITE_ATLAS_API_URL.trim()
  : "";
const DEFAULT_API_KEY =
  typeof import.meta.env.VITE_ATLAS_API_KEY === "string"
    ? import.meta.env.VITE_ATLAS_API_KEY.trim()
    : "";

// Standard IUGG Earth Radius in meters
const IUGG_EARTH_RADIUS_METERS = 6371008.8;

// OpenStreetMap & upstream service throttling (Policy-compliant)
const NOMINATIM_CACHE_PREFIX = "parkit_nominatim_cache_";
const endpointThrottleMap = new Map();

async function throttleEndpoint(key, minGapMs = 1050) {
  const now = Date.now();
  const last = endpointThrottleMap.get(key) || 0;
  const elapsed = now - last;
  if (elapsed < minGapMs) {
    await new Promise((resolve) => setTimeout(resolve, minGapMs - elapsed));
  }
  endpointThrottleMap.set(key, Date.now());
}

async function throttleNominatimRequest() {
  return throttleEndpoint("nominatim", 1050);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onAbort, { once: true });
    }
  }
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      referrerPolicy: "strict-origin-when-cross-origin",
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onAbort);
    }
  }
}

// Available tile styles (100% Key-Free, Zero-Watermark)
export const ATLAS_MAP_STYLES = {
  voyager: {
    id: "voyager",
    name: "Atlas Voyager Streets (Key-Free OSM)",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    filter: "contrast(1.04) saturate(1.08)",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors • ATLAS MAPS API',
    maxZoom: 19
  },
  dark: {
    id: "dark",
    name: "Atlas Dark Matter (Key-Free Night Mode)",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    filter: "invert(100%) hue-rotate(180deg) brightness(95%) contrast(90%)",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors • ATLAS MAPS API',
    maxZoom: 19
  },
  satellite: {
    id: "satellite",
    name: "Atlas World Satellite (Key-Free Aerial)",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    filter: "none",
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics • ATLAS MAPS API',
    maxZoom: 19
  },
  topo: {
    id: "topo",
    name: "Atlas Terrain & Topo (Key-Free)",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    filter: "none",
    attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap',
    maxZoom: 17
  }
};

export const ATLAS_TILE_STYLES = ATLAS_MAP_STYLES;

// =========================================================================
// WEBCRYPTO PBKDF2 CRYPTOGRAPHIC VAULT (Interoperable with FastAPI Backend)
// =========================================================================

const REGISTRY_STORAGE_KEY = "parkit_users_registry_v1";

function getLocalUserRegistry() {
  try {
    const raw = localStorage.getItem(REGISTRY_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

function saveLocalUserRegistry(users) {
  try {
    localStorage.setItem(REGISTRY_STORAGE_KEY, JSON.stringify(users));
  } catch {}
}

async function hashPasswordWebCrypto(password) {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    throw new Error("Secure WebCrypto API is unavailable in this browser context.");
  }
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(salt).map((b) => b.toString(16).padStart(2, "0")).join("");
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt,
      iterations: 100000,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  const hashHex = Array.from(new Uint8Array(derivedBits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${saltHex}:${hashHex}`;
}

async function verifyPasswordWebCrypto(plainPassword, storedHash) {
  if (!storedHash || typeof window === "undefined" || !window.crypto?.subtle) {
    return false;
  }
  try {
    if (storedHash.includes(":")) {
      const [saltHex, expectedHashHex] = storedHash.split(":");
      const saltBytes = new Uint8Array(
        saltHex.match(/.{1,2}/g).map((byte) => parseInt(byte, 16))
      );
      const enc = new TextEncoder();
      const keyMaterial = await window.crypto.subtle.importKey(
        "raw",
        enc.encode(plainPassword),
        { name: "PBKDF2" },
        false,
        ["deriveBits"]
      );
      const derivedBits = await window.crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: saltBytes,
          iterations: 100000,
          hash: "SHA-256"
        },
        keyMaterial,
        256
      );
      const calcHashHex = Array.from(new Uint8Array(derivedBits))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return calcHashHex === expectedHashHex;
    } else {
      const enc = new TextEncoder();
      const hashBuffer = await window.crypto.subtle.digest("SHA-256", enc.encode(plainPassword));
      const calcHex = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return calcHex === storedHash;
    }
  } catch {
    return false;
  }
}

function isWithinIndiaBounds(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 6.0 && lat <= 37.6 && lng >= 68.0 && lng <= 97.5;
}

/**
 * Shared India-specific address formatter across Photon & Nominatim responses
 */
function formatIndianLocationParts({ addr = {}, primaryName = "", displayName = "", lat = 19.0760, lng = 72.8777 }) {
  const street = addr.road || addr.street || addr.pedestrian || addr.footway || "";
  const road = [addr.housenumber, street].filter(Boolean).join(" ");
  const suburb =
    addr.suburb ||
    addr.neighbourhood ||
    addr.locality ||
    addr.residential ||
    addr.commercial ||
    addr.district ||
    addr.subdistrict ||
    "";
  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.city_district ||
    addr.county ||
    addr.state_district ||
    "";
  const state = addr.state || "";
  const postcode = addr.postcode || "";

  let locality = "";
  if (city && state) {
    locality = `${city}, ${state}`;
  } else if (suburb && state) {
    locality = `${suburb}, ${state}`;
  } else if (city) {
    locality = city;
  } else if (suburb) {
    locality = suburb;
  } else if (state) {
    locality = state;
  } else {
    locality = displayName
      ? displayName.split(",").slice(0, 2).join(",").trim()
      : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }

  const rawParts = [
    primaryName && primaryName.toLowerCase() !== city.toLowerCase() && primaryName !== postcode ? primaryName : "",
    road,
    suburb,
    city,
    state,
    postcode
  ].filter(Boolean);

  const uniqueParts = [];
  const seen = new Set();
  for (const part of rawParts) {
    const key = String(part).trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      uniqueParts.push(String(part).trim());
    }
  }

  const formattedAddress =
    uniqueParts.length > 0 ? uniqueParts.join(", ") : (displayName || `${lat.toFixed(4)}, ${lng.toFixed(4)}`);

  return {
    locality,
    city: city || suburb || "",
    state,
    postcode,
    formattedAddress,
    displayName: displayName || formattedAddress
  };
}

class AtlasMapsClient {
  constructor(baseUrl = DEFAULT_API_URL, apiKey = DEFAULT_API_KEY) {
    const validatedUrl = isAllowedBackendOrigin(baseUrl) ? baseUrl.trim().replace(/\/+$/, "") : "";
    this.baseUrl = validatedUrl;
    this.apiKey = typeof apiKey === "string" ? apiKey.trim() : "";
    this.backendHealthy = null;
    this.lastHealthCheck = 0;
    this.modeListeners = new Set();
  }

  _getHeaders(extra = {}) {
    const headers = { Accept: "application/json", ...extra };
    if (this.apiKey) {
      headers["X-API-Key"] = this.apiKey;
    }
    return headers;
  }

  setApiKey(newKey) {
    this.apiKey = typeof newKey === "string" ? newKey.trim() : "";
  }

  onModeChange(listener) {
    this.modeListeners.add(listener);
    return () => this.modeListeners.delete(listener);
  }

  _notifyMode(isBackend) {
    this.modeListeners.forEach((fn) => fn(isBackend));
  }

  /**
   * Health check with 15s caching
   */
  async checkBackendHealth() {
    if (!this.baseUrl) {
      this.backendHealthy = false;
      return false;
    }

    const now = Date.now();
    if (this.backendHealthy !== null && now - this.lastHealthCheck < 15000) {
      return this.backendHealthy;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      clearTimeout(timeoutId);
      const isOk = res.ok;
      if (this.backendHealthy !== isOk) {
        this.backendHealthy = isOk;
        this._notifyMode(isOk);
      }
      this.lastHealthCheck = now;
      return isOk;
    } catch {
      if (this.backendHealthy !== false) {
        this.backendHealthy = false;
        this._notifyMode(false);
      }
      this.lastHealthCheck = now;
      return false;
    }
  }

  /**
   * Local IUGG Great-Circle Haversine calculation + Initial Bearing
   */
  calculateHaversine(lat1, lon1, lat2, lon2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const deltaPhi = toRad(lat2 - lat1);
    const deltaLambda = toRad(lon2 - lon1);

    const a =
      Math.sin(deltaPhi / 2) ** 2 +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    const meters = IUGG_EARTH_RADIUS_METERS * c;

    // Bearing
    const y = Math.sin(deltaLambda) * Math.cos(phi2);
    const x =
      Math.cos(phi1) * Math.sin(phi2) -
      Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
    const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;

    return {
      distanceMeters: Math.round(meters * 10) / 10,
      distanceKm: Math.round((meters / 1000) * 100) / 100,
      initialBearingDegrees: Math.round(bearing * 10) / 10
    };
  }

  /**
   * Geocode Address Search (Backend primary -> Nominatim fallback)
   */
  async geocodeSearch(query, limit = 5, countryCodes = "in") {
    const cleanInput = sanitizeText(query, { maxLength: 160 });
    if (!cleanInput) return [];

    const safeLimit = Math.min(10, Math.max(1, Number(limit) || 5));
    const isBackendUp = await this.checkBackendHealth();
    if (isBackendUp) {
      try {
        const url = new URL(`${this.baseUrl}/v1/geocode/search`);
        url.searchParams.set("q", cleanInput);
        url.searchParams.set("limit", String(safeLimit));
        if (countryCodes) url.searchParams.set("country_codes", sanitizeText(countryCodes, { maxLength: 8 }));

        const res = await fetchWithTimeout(url.toString(), {
          headers: this._getHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          return (Array.isArray(data) ? data : []).map((item) => ({
            placeId: item.place_id,
            name: item.name,
            displayName: item.display_name,
            lat: item.latitude,
            lng: item.longitude,
            city: item.city,
            state: item.state,
            country: item.country,
            source: "ATLAS Gateway"
          }));
        }
      } catch {}
    }

    // Direct Browser Fallback: Nominatim (Throttled & Cached per OSM Fair Use Policy)
    const cleanQuery = cleanInput.toLowerCase();
    const cacheKey = NOMINATIM_CACHE_PREFIX + encodeURIComponent(cleanQuery);
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.timestamp < 24 * 60 * 60 * 1000 && Array.isArray(parsed.data)) {
          return parsed.data;
        }
      }
    } catch {}

    try {
      await throttleNominatimRequest();
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${safeLimit}&q=${encodeURIComponent(
        cleanInput
      )}${countryCodes ? `&countrycodes=${encodeURIComponent(countryCodes)}` : ""}`;
      const res = await fetchWithTimeout(url, {
        headers: { Accept: "application/json" }
      });
      if (!res.ok) return [];
      const data = await res.json();
      const results = (Array.isArray(data) ? data : []).map((item) => {
        const addr = item.address || {};
        return {
          placeId: String(item.place_id),
          name: item.name || (item.display_name ? item.display_name.split(",")[0] : cleanInput),
          displayName: item.display_name,
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          city: addr.city || addr.town || addr.suburb || addr.district,
          state: addr.state,
          country: addr.country,
          source: "Direct OpenStreetMap Adapter"
        };
      });

      try {
        localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data: results }));
      } catch {}

      return results;
    } catch {
      return [];
    }
  }

  /**
   * Pan-India Live Autocomplete Search (350ms debounced from UI)
   * Combines Photon (fast POI/landmark search biased to India) &
   * OpenStreetMap Nominatim (countrycodes=in for exact PIN codes & gates),
   * with localStorage caching, AbortController signal support, and rate throttling.
   */
  async autocompleteSearch(query, { limit = 6, signal } = {}) {
    const cleanQuery = sanitizeText(query, { maxLength: 160 });
    if (!cleanQuery || cleanQuery.length < 2) return [];

    const safeLimit = Math.min(10, Math.max(1, Number(limit) || 6));
    const cacheKey = `${NOMINATIM_CACHE_PREFIX}ac_in_${encodeURIComponent(cleanQuery.toLowerCase())}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.timestamp < 24 * 60 * 60 * 1000 && Array.isArray(parsed.data)) {
          return parsed.data.slice(0, safeLimit);
        }
      }
    } catch {}

    const isPinCode = /^\d{6}$/.test(cleanQuery);

    // 1. Photon Live India-Biased Search (throttled at 300ms min spacing)
    const fetchPhoton = async () => {
      try {
        await throttleEndpoint("photon", 300);
        if (signal?.aborted) return [];
        const photonQuery = isPinCode ? `${cleanQuery} India` : cleanQuery;
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          photonQuery
        )}&lat=20.5937&lon=78.9629&limit=${safeLimit}`;
        const res = await fetchWithTimeout(url, { signal, headers: { Accept: "application/json" } });
        if (!res.ok) return [];
        const data = await res.json();
        const features = Array.isArray(data?.features) ? data.features : [];

        return features
          .map((feat, idx) => {
            const coords = feat?.geometry?.coordinates || [];
            const lng = parseFloat(coords[0]);
            const lat = parseFloat(coords[1]);
            const props = feat?.properties || {};

            const inIndia =
              props.countrycode === "IN" ||
              props.country === "India" ||
              isWithinIndiaBounds(lat, lng);
            if (!inIndia || !isValidCoordinate(lat, lng)) return null;

            const primaryName = props.name || props.street || props.district || props.city || cleanQuery;
            const formatted = formatIndianLocationParts({
              addr: props,
              primaryName,
              lat,
              lng
            });

            return {
              id: `photon_${props.osm_id || idx}_${lat.toFixed(4)}`,
              name: primaryName,
              title: primaryName,
              displayName: formatted.formattedAddress,
              formattedAddress: formatted.formattedAddress,
              locality: formatted.locality,
              city: formatted.city,
              state: formatted.state,
              postcode: formatted.postcode,
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
              source: "Photon India"
            };
          })
          .filter(Boolean);
      } catch {
        return [];
      }
    };

    // 2. OpenStreetMap Nominatim Search (countrycodes=in, throttled 1050ms)
    const fetchNominatim = async () => {
      try {
        await throttleNominatimRequest();
        if (signal?.aborted) return [];
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&addressdetails=1&q=${encodeURIComponent(
          cleanQuery
        )}&limit=${safeLimit}`;
        const res = await fetchWithTimeout(url, { signal, headers: { Accept: "application/json" } });
        if (!res.ok) return [];
        const data = await res.json();
        return (Array.isArray(data) ? data : [])
          .map((item) => {
            const lat = parseFloat(item.lat);
            const lng = parseFloat(item.lon);
            if (!isValidCoordinate(lat, lng)) return null;

            const primaryName = item.name || (item.display_name ? item.display_name.split(",")[0].trim() : cleanQuery);
            const formatted = formatIndianLocationParts({
              addr: item.address || {},
              primaryName,
              displayName: item.display_name,
              lat,
              lng
            });

            return {
              id: `nom_${item.place_id}`,
              name: primaryName,
              title: primaryName,
              displayName: item.display_name || formatted.formattedAddress,
              formattedAddress: formatted.formattedAddress,
              locality: formatted.locality,
              city: formatted.city,
              state: formatted.state,
              postcode: formatted.postcode,
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
              source: "OpenStreetMap Nominatim"
            };
          })
          .filter(Boolean);
      } catch {
        return [];
      }
    };

    const [photonResults, nominatimResults] = await Promise.all([fetchPhoton(), fetchNominatim()]);
    if (signal?.aborted) return [];

    const combined = isPinCode
      ? [...nominatimResults, ...photonResults]
      : [...photonResults, ...nominatimResults];

    const deduped = [];
    for (const candidate of combined) {
      const isDup = deduped.some((existing) => {
        const sameTitle = existing.title.toLowerCase() === candidate.title.toLowerCase();
        const closeBy =
          Math.abs(existing.lat - candidate.lat) < 0.0015 &&
          Math.abs(existing.lng - candidate.lng) < 0.0015;
        return closeBy && (sameTitle || existing.locality.toLowerCase() === candidate.locality.toLowerCase());
      });
      if (!isDup) {
        deduped.push(candidate);
      }
      if (deduped.length >= safeLimit) break;
    }

    if (deduped.length > 0) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data: deduped }));
      } catch {}
    }

    return deduped;
  }

  /**
   * Direct Precision Auto-Locate using getCurrentPosition (500m accuracy threshold)
   * Calls navigator.geolocation.getCurrentPosition with { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }.
   * Flags accuracy > 500m as coarse IP/laptop approximation and falls back cleanly on error.
   */
  async getCurrentPositionDirect() {
    if (typeof window === "undefined" || !navigator?.geolocation) {
      return this.getFallbackIpLocation();
    }

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const acc = Math.round(pos.coords.accuracy || 5000);
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracy: acc,
            isApproximate: acc > 500,
            isFallbackIp: false,
            source: acc <= 500 ? `GPS Sensor (±${acc}m)` : `Coarse Wi-Fi/ISP Fix (±${acc}m)`
          });
        },
        async (err) => {
          console.warn("Geolocation getCurrentPosition error:", err?.code, err?.message);
          const fallback = await this.getFallbackIpLocation();
          resolve(fallback);
        },
        {
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: 0
        }
      );
    });
  }

  /**
   * Preserved high-accuracy helper alias (delegates to getCurrentPositionDirect)
   */
  async getCurrentPositionHighAccuracy() {
    return this.getCurrentPositionDirect();
  }

  /**
   * IP-based Geolocation Fallback (ipapi.co / ipwho.is)
   */
  async getFallbackIpLocation() {
    // 1. Try ipapi.co
    try {
      await throttleEndpoint("ip_lookup", 2000);
      const res = await fetchWithTimeout("https://ipapi.co/json/", {
        headers: { Accept: "application/json" }
      });
      if (res.ok) {
        const data = await res.json();
        const lat = parseFloat(data.latitude);
        const lng = parseFloat(data.longitude);
        if (isValidCoordinate(lat, lng)) {
          return {
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            accuracy: 5000,
            isApproximate: true,
            isFallbackIp: true,
            city: sanitizeText(data.city || "", { maxLength: 80 }),
            state: sanitizeText(data.region || "", { maxLength: 80 }),
            country: sanitizeText(data.country_name || "India", { maxLength: 60 }),
            source: "Approximate Network IP Geolocation"
          };
        }
      }
    } catch {}

    // 2. Try ipwho.is
    try {
      const res = await fetchWithTimeout("https://ipwho.is/");
      if (res.ok) {
        const data = await res.json();
        const lat = parseFloat(data.latitude);
        const lng = parseFloat(data.longitude);
        if (data.success && isValidCoordinate(lat, lng)) {
          return {
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            accuracy: 6000,
            isApproximate: true,
            isFallbackIp: true,
            city: sanitizeText(data.city || "", { maxLength: 80 }),
            state: sanitizeText(data.region || "", { maxLength: 80 }),
            country: sanitizeText(data.country || "India", { maxLength: 60 }),
            source: "Approximate Network IP Geolocation"
          };
        }
      }
    } catch {}

    // Default pan-India fallback
    return {
      lat: 19.0760,
      lng: 72.8777,
      accuracy: 10000,
      isApproximate: true,
      isFallbackIp: true,
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      source: "Default Hub Fallback"
    };
  }

  /**
   * Reverse Geocode with India-Specific Address Breakdown & Caching
   * (Backend primary -> Nominatim zoom=18 fallback)
   */
  async reverseGeocode(lat, lng) {
    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);
    if (!isValidCoordinate(latNum, lngNum)) {
      return {
        displayName: "Invalid coordinates",
        formattedAddress: "",
        locality: "",
        city: "",
        state: "",
        lat: 19.0760,
        lng: 72.8777,
        source: "Invalid"
      };
    }

    const cacheKey = `${NOMINATIM_CACHE_PREFIX}rev_${latNum.toFixed(5)}_${lngNum.toFixed(5)}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.timestamp < 24 * 60 * 60 * 1000) {
          return parsed.data;
        }
      }
    } catch {}

    const isBackendUp = await this.checkBackendHealth();
    if (isBackendUp) {
      try {
        const url = `${this.baseUrl}/v1/geocode/reverse?lat=${encodeURIComponent(latNum)}&lon=${encodeURIComponent(lngNum)}`;
        const res = await fetchWithTimeout(url, {
          headers: this._getHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          const result = {
            displayName: data.display_name,
            formattedAddress: data.display_name,
            locality: data.display_name ? data.display_name.split(",").slice(0, 2).join(",").trim() : "",
            city: "",
            state: "",
            lat: data.latitude,
            lng: data.longitude,
            source: "ATLAS Gateway"
          };
          try {
            localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data: result }));
          } catch {}
          return result;
        }
      } catch {}
    }

    // Direct Nominatim Adapter (zoom=18, addressdetails=1, throttled per OSM policy)
    try {
      await throttleNominatimRequest();
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${encodeURIComponent(
        latNum
      )}&lon=${encodeURIComponent(lngNum)}`;
      const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("Nominatim HTTP error");
      const item = await res.json();

      const primaryName = item.name || "";
      const formatted = formatIndianLocationParts({
        addr: item.address || {},
        primaryName,
        displayName: item.display_name,
        lat: latNum,
        lng: lngNum
      });

      const result = {
        displayName: item.display_name || formatted.formattedAddress,
        formattedAddress: formatted.formattedAddress,
        locality: formatted.locality,
        city: formatted.city,
        state: formatted.state,
        postcode: formatted.postcode,
        lat: parseFloat(item.lat || latNum),
        lng: parseFloat(item.lon || lngNum),
        source: "ATLAS OpenStreetMap Adapter"
      };

      try {
        localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data: result }));
      } catch {}

      return result;
    } catch {
      return {
        displayName: `Coordinates: ${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`,
        formattedAddress: `Coordinates: ${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`,
        locality: `${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`,
        city: "",
        state: "",
        postcode: "",
        lat: latNum,
        lng: lngNum,
        source: "Local Fallback"
      };
    }
  }

  /**
   * Calculate Road Route (Backend primary -> Project OSRM fallback -> Geodesic corridor)
   */
  async calculateRoute(startLat, startLng, endLat, endLng, profile = "driving") {
    if (!isValidCoordinate(startLat, startLng) || !isValidCoordinate(endLat, endLng)) {
      throw new Error("Invalid route coordinates.");
    }

    const straight = this.calculateHaversine(startLat, startLng, endLat, endLng);
    const safeProfile = ["driving", "walking", "cycling"].includes(profile) ? profile : "driving";
    const isBackendUp = await this.checkBackendHealth();

    if (isBackendUp) {
      try {
        const url = `${this.baseUrl}/v1/route?start_lat=${encodeURIComponent(startLat)}&start_lon=${encodeURIComponent(
          startLng
        )}&end_lat=${encodeURIComponent(endLat)}&end_lon=${encodeURIComponent(endLng)}&profile=${safeProfile}&steps=true`;
        const res = await fetchWithTimeout(url, {
          headers: this._getHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          const leafletCoords = (data.geometry?.coordinates || []).map((c) => [c[1], c[0]]);
          return {
            distanceKm: data.distance_km,
            distanceMeters: data.distance_meters,
            durationMinutes: data.duration_minutes,
            durationSeconds: data.duration_seconds,
            straightDistanceKm: data.straight_distance_km,
            bearingDegrees: data.initial_bearing_degrees,
            profile: data.profile,
            leafletCoords: leafletCoords.length > 0 ? leafletCoords : [[startLat, startLng], [endLat, endLng]],
            steps: data.steps || [],
            provider: `${data.provider} (via ATLAS Gateway)`
          };
        }
      } catch {}
    }

    // Direct OSRM Fallback (throttled)
    const profileMap = {
      driving: "driving",
      walking: "foot",
      cycling: "bike"
    };
    const osrmProfile = profileMap[safeProfile] || "driving";
    const osrmUrl = `https://router.project-osrm.org/route/v1/${osrmProfile}/${encodeURIComponent(
      startLng
    )},${encodeURIComponent(startLat)};${encodeURIComponent(endLng)},${encodeURIComponent(
      endLat
    )}?overview=full&geometries=geojson&steps=true`;

    try {
      await throttleEndpoint("osrm", 500);
      const res = await fetchWithTimeout(osrmUrl);
      if (res.ok) {
        const data = await res.json();
        if (data.routes && data.routes[0]) {
          const r = data.routes[0];
          const roadDistKm = Math.round((r.distance / 1000) * 100) / 100;
          const roadMins = Math.max(1, Math.round(r.duration / 60));
          const leafletCoords = (r.geometry?.coordinates || []).map((c) => [c[1], c[0]]);

          const steps = (r.legs?.[0]?.steps || []).map((st) => {
            const mType = st.maneuver?.type || "continue";
            const mMod = st.maneuver?.modifier || "";
            const roadName = sanitizeText(st.name || "road", { maxLength: 80 });
            let instruction = `Continue on ${roadName}`;
            if (mType === "depart") instruction = `Head on ${roadName}`;
            else if (mType === "arrive") instruction = "Arrive at destination";
            else if (mMod) instruction = `Turn ${mMod} onto ${roadName}`;

            return {
              instruction,
              distance_meters: Math.round(st.distance),
              duration_seconds: Math.round(st.duration),
              name: roadName,
              maneuver_type: mType
            };
          });

          return {
            distanceKm: roadDistKm,
            distanceMeters: r.distance,
            durationMinutes: roadMins,
            durationSeconds: r.duration,
            straightDistanceKm: straight.distanceKm,
            bearingDegrees: straight.initialBearingDegrees,
            profile: safeProfile,
            leafletCoords: leafletCoords.length > 0 ? leafletCoords : [[startLat, startLng], [endLat, endLng]],
            steps,
            provider: "Direct Project OSRM Engine"
          };
        }
      }
    } catch {}

    // Geodesic corridor fallback
    const estRoadKm = Math.round(straight.distanceKm * 1.25 * 100) / 100;
    const speedKmh = safeProfile === "driving" ? 35 : safeProfile === "cycling" ? 15 : 4.5;
    const estMins = Math.max(1, Math.round((estRoadKm / speedKmh) * 60));

    return {
      distanceKm: estRoadKm,
      distanceMeters: Math.round(estRoadKm * 1000),
      durationMinutes: estMins,
      durationSeconds: estMins * 60,
      straightDistanceKm: straight.distanceKm,
      bearingDegrees: straight.initialBearingDegrees,
      profile: safeProfile,
      leafletCoords: [[startLat, startLng], [endLat, endLng]],
      steps: [
        {
          instruction: `Head directly toward destination corridor (bearing ${straight.initialBearingDegrees}°)`,
          distance_meters: Math.round(estRoadKm * 1000),
          duration_seconds: estMins * 60,
          name: "Direct Corridor"
        }
      ],
      provider: "Local Kinematic Haversine Fallback"
    };
  }

  /**
   * Nearby Places & POIs (Backend primary -> Overpass API fallback)
   */
  async getNearbyPlaces(lat, lng, category = "ev_charging_stations", radius = 2500) {
    if (!isValidCoordinate(lat, lng)) {
      return { category, places: [], count: 0, provider: "Invalid coordinates" };
    }

    const safeRadius = Math.min(5000, Math.max(200, Number(radius) || 2500));
    const isBackendUp = await this.checkBackendHealth();
    if (isBackendUp) {
      try {
        const url = `${this.baseUrl}/v1/places/nearby?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(
          lng
        )}&radius=${safeRadius}&category=${encodeURIComponent(category)}&limit=30`;
        const res = await fetchWithTimeout(url, {
          headers: this._getHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          return {
            category: data.category,
            places: (data.places || []).map((p) => ({
              ...p,
              name: sanitizeText(p.name || "POI", { maxLength: 100 })
            })),
            count: data.count || 0,
            provider: `${data.provider} (via ATLAS Gateway)`
          };
        }
      } catch {}
    }

    // Direct Browser Fallback: Overpass API (throttled 2000ms)
    const categoryTagMap = {
      ev_charging_stations: 'node["amenity"="charging_station"]',
      fuel_stations: 'node["amenity"="fuel"]',
      petrol_pumps: 'node["amenity"="fuel"]',
      parking_areas: 'node["amenity"="parking"]',
      hospitals: 'node["amenity"="hospital"]'
    };
    const tag = categoryTagMap[category] || 'node["amenity"="charging_station"]';
    const safeLat = parseFloat(lat);
    const safeLng = parseFloat(lng);
    const overpassQl = `[out:json][timeout:8];(${tag}(around:${safeRadius},${safeLat},${safeLng}););out center 25;`;

    try {
      await throttleEndpoint("overpass", 2000);
      const res = await fetchWithTimeout("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(overpassQl)
      });
      if (!res.ok) return { category, places: [], count: 0, provider: "Unavailable" };
      const data = await res.json();
      const elements = data.elements || [];

      const places = elements
        .map((el) => {
          const pLat = el.lat || el.center?.lat;
          const pLng = el.lon || el.center?.lon;
          if (!isValidCoordinate(pLat, pLng)) return null;
          const dist = this.calculateHaversine(safeLat, safeLng, pLat, pLng);
          const tags = el.tags || {};
          const rawName = tags.name || tags.operator || tags.brand || `${category.replace(/_/g, " ")} #${el.id}`;
          const name = sanitizeText(rawName, { maxLength: 100 });

          return {
            id: `osm_${el.id}`,
            name,
            category,
            latitude: pLat,
            longitude: pLng,
            distance_meters: dist.distanceMeters,
            distance_km: dist.distanceKm,
            tags
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.distance_meters - b.distance_meters);

      return {
        category,
        places,
        count: places.length,
        provider: "Direct Overpass API Adapter"
      };
    } catch {
      return { category, places: [], count: 0, provider: "Unavailable" };
    }
  }

  /**
   * Get Developer Usage Stats
   */
  async getAccountUsage() {
    if (!this.baseUrl) return null;
    try {
      const res = await fetchWithTimeout(`${this.baseUrl}/v1/account/usage`, {
        headers: this._getHeaders()
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  // =========================================================================
  // PARKIT PERSISTENT DATABASE API
  // =========================================================================

  /**
   * Register new user (Hybrid Dual-Engine: Cloud FastAPI Database + WebCrypto Fallback)
   */
  async signupUser(userData) {
    const email = sanitizeText(userData.email, { maxLength: 254 }).toLowerCase();
    const name = sanitizeText(userData.name, { maxLength: 80 });
    const phone = userData.phone ? sanitizeText(userData.phone, { maxLength: 20 }) : null;
    const password = userData.password;
    const confirmPassword = userData.confirmPassword;
    const safeRole = userData.role === "owner" ? "owner" : "driver";

    if (!name || name.length < 2) {
      const err = new Error("Please enter your full name.");
      err.status = 400;
      throw err;
    }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      const err = new Error("Please enter a valid email address.");
      err.status = 400;
      throw err;
    }
    if (!password || typeof password !== "string" || password.length < 6 || password.length > 128) {
      const err = new Error("Password must be between 6 and 128 characters.");
      err.status = 400;
      throw err;
    }
    if (confirmPassword && password !== confirmPassword) {
      const err = new Error("Passwords do not match. Please ensure both fields are identical.");
      err.status = 400;
      throw err;
    }

    const isCloudConfigured = Boolean(this.baseUrl && isAllowedBackendOrigin(this.baseUrl));
    if (isCloudConfigured) {
      try {
        const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/auth/signup`, {
          method: "POST",
          headers: this._getHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            name,
            email,
            phone,
            role: safeRole,
            password,
            confirmPassword
          })
        });

        if (res.ok) {
          const user = await res.json();
          const registry = getLocalUserRegistry().filter((u) => u.email !== email);
          registry.push(user);
          saveLocalUserRegistry(registry);
          return user;
        }

        if (res.status === 400 || res.status === 409) {
          const errData = await res.json().catch(() => ({}));
          const err = new Error(errData.detail || "Email is already registered. Please log in instead.");
          err.status = res.status;
          throw err;
        }

        if (res.status !== 405 && res.status !== 404) {
          const errData = await res.json().catch(() => ({}));
          const err = new Error(errData.detail || `Registration failed (${res.status})`);
          err.status = res.status;
          throw err;
        }
      } catch (err) {
        if (err.status === 400 || err.status === 409) throw err;
      }
    }

    // Local cryptographic fallback when no backend or Supabase configured
    const registry = getLocalUserRegistry();
    const existing = registry.find((u) => u.email?.toLowerCase() === email);
    if (existing) {
      const err = new Error("Email is already registered. Please log in instead.");
      err.status = 400;
      throw err;
    }

    const saltedHash = await hashPasswordWebCrypto(password);
    const newUser = {
      id: "usr-" + Date.now(),
      name,
      email,
      phone,
      role: safeRole,
      password_hash: saltedHash,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString()
    };

    registry.push(newUser);
    saveLocalUserRegistry(registry);

    return {
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      phone: newUser.phone,
      role: newUser.role
    };
  }

  /**
   * Authenticate user (Hybrid Dual-Engine: Cloud FastAPI Database + WebCrypto Fallback)
   */
  async loginUser(userData) {
    if (userData?.authMode === "signup") {
      return this.signupUser(userData);
    }

    const email = sanitizeText(userData.email, { maxLength: 254 }).toLowerCase();
    const password = userData.password;

    if (!email) {
      const err = new Error("Please enter your email address.");
      err.status = 400;
      throw err;
    }
    if (!password || typeof password !== "string" || password.length > 128) {
      const err = new Error("Password is required to log in.");
      err.status = 400;
      throw err;
    }

    const isCloudConfigured = Boolean(this.baseUrl && isAllowedBackendOrigin(this.baseUrl));
    if (isCloudConfigured) {
      try {
        const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/auth/login`, {
          method: "POST",
          headers: this._getHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ email, password, authMode: "login" })
        });

        if (res.ok) {
          const user = await res.json();
          return user;
        }

        if (res.status === 401 || res.status === 400) {
          const errData = await res.json().catch(() => ({}));
          const err = new Error(errData.detail || "Incorrect password. Please try again.");
          err.status = res.status;
          throw err;
        }

        if (res.status !== 405 && res.status !== 404) {
          const errData = await res.json().catch(() => ({}));
          const err = new Error(errData.detail || `Authentication failed (${res.status})`);
          err.status = res.status;
          throw err;
        }
      } catch (err) {
        if (err.status === 401 || err.status === 400) throw err;
      }
    }

    const registry = getLocalUserRegistry();
    const foundUser = registry.find((u) => u.email?.toLowerCase() === email);

    if (!foundUser) {
      const err = new Error("Account not found. Please sign up first.");
      err.status = 401;
      throw err;
    }

    const isMatch = await verifyPasswordWebCrypto(password, foundUser.password_hash);
    if (!isMatch) {
      const err = new Error("Incorrect password. Please try again.");
      err.status = 401;
      throw err;
    }

    foundUser.lastLoginAt = new Date().toISOString();
    saveLocalUserRegistry(registry);

    return {
      id: foundUser.id,
      name: foundUser.name,
      email: foundUser.email,
      phone: foundUser.phone,
      role: foundUser.role === "owner" ? "owner" : "driver"
    };
  }

  /**
   * Fetch all listings from persistent database
   */
  async fetchListings(category = null, locality = null) {
    if (!this.baseUrl) return null;
    try {
      const params = new URLSearchParams();
      if (category && category !== "all") params.append("category", category);
      if (locality && locality !== "all") params.append("locality", locality);
      const url = `${this.baseUrl}/v1/parkit/listings${params.toString() ? "?" + params.toString() : ""}`;
      const res = await fetchWithTimeout(url, {
        headers: this._getHeaders()
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  /**
   * Insert new listing into database
   */
  async createListing(listingData) {
    if (!this.baseUrl) return null;
    try {
      const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/listings`, {
        method: "POST",
        headers: this._getHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(listingData)
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  /**
   * Update listing availability/pricing in database
   */
  async updateListing(listingId, updatedFields) {
    if (!this.baseUrl) return null;
    try {
      const safeId = encodeURIComponent(listingId);
      const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/listings/${safeId}`, {
        method: "PATCH",
        headers: this._getHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(updatedFields)
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  /**
   * Delete listing from database
   */
  async deleteListing(listingId) {
    if (!this.baseUrl) return null;
    try {
      const safeId = encodeURIComponent(listingId);
      const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/listings/${safeId}`, {
        method: "DELETE",
        headers: this._getHeaders()
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  /**
   * Fetch all bookings from database
   */
  async fetchBookings(userEmail = null) {
    if (!this.baseUrl) return null;
    try {
      const url = userEmail
        ? `${this.baseUrl}/v1/parkit/bookings?user_email=${encodeURIComponent(userEmail)}`
        : `${this.baseUrl}/v1/parkit/bookings`;
      const res = await fetchWithTimeout(url, {
        headers: this._getHeaders()
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  /**
   * Create booking in database (handles 409 Conflict)
   */
  async createBooking(bookingData) {
    if (!this.baseUrl) return null;
    const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/bookings`, {
      method: "POST",
      headers: this._getHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(bookingData)
    });

    if (res.status === 409) {
      const errorData = await res.json().catch(() => ({}));
      const msg = errorData.detail || "This parking slot is already booked for the selected time window.";
      const conflictErr = new Error(msg);
      conflictErr.status = 409;
      throw conflictErr;
    }

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.detail || `Booking failed with status ${res.status}`);
    }

    return await res.json();
  }

  /**
   * Cancel booking in database
   */
  async cancelBooking(bookingId) {
    if (!this.baseUrl) return null;
    try {
      const safeId = encodeURIComponent(bookingId);
      const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/bookings/${safeId}/cancel`, {
        method: "PATCH",
        headers: this._getHeaders()
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  /**
   * Fetch messages for a listing
   */
  async fetchMessages(listingId) {
    if (!this.baseUrl) return null;
    try {
      const safeId = encodeURIComponent(listingId);
      const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/messages/${safeId}`, {
        headers: this._getHeaders()
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }

  /**
   * Post a message for a listing
   */
  async sendChatMessage(listingId, messageData) {
    if (!this.baseUrl) return null;
    try {
      const safeId = encodeURIComponent(listingId);
      const res = await fetchWithTimeout(`${this.baseUrl}/v1/parkit/messages/${safeId}`, {
        method: "POST",
        headers: this._getHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(messageData)
      });
      if (res.ok) return await res.json();
    } catch {}
    return null;
  }
}

// Export singleton instance
export const atlasMaps = new AtlasMapsClient();
export default atlasMaps;

