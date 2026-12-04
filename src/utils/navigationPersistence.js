/**
 * PARKIT — Tab, Hash & Session Navigation Persistence Helpers
 * Synchronizes active view tabs across URL hashes and sessionStorage
 * without interfering with Supabase OAuth / recovery URL fragments.
 */

export const STORAGE_KEYS_NAV = {
  ACTIVE_TAB: "parkit_active_tab",
  LAST_MODE: "parkit_last_mode",
  INTRO_SEEN: "parkit_intro_seen"
};

export const VALID_TABS = new Set([
  "explore",
  "find",
  "host",
  "bookings",
  "workspace"
]);

export const VALID_MODES = new Set([
  "landing",
  "rent_it",
  "give_to_rent",
  "purpose_select"
]);

const TAB_TO_HASH = {
  explore: "#/explore",
  find: "#/find-parking",
  host: "#/list-space",
  bookings: "#/my-bookings",
  workspace: "#/workspace"
};

const HASH_TO_TAB = {
  "#/explore": "explore",
  "#explore": "explore",
  "#/find-parking": "find",
  "#find-parking": "find",
  "#/find": "find",
  "#/list-space": "host",
  "#list-space": "host",
  "#/host": "host",
  "#/my-bookings": "bookings",
  "#my-bookings": "bookings",
  "#/bookings": "bookings",
  "#/workspace": "workspace",
  "#workspace": "workspace"
};

export function isSupabaseAuthHash(hash = "") {
  return /(?:access_token=|refresh_token=|error_description=|type=recovery|type=magiclink|type=signup)/i.test(
    String(hash || "")
  );
}

export function parseTabFromHash(hash = "") {
  const clean = String(hash || "").trim().toLowerCase().split("?")[0];
  return HASH_TO_TAB[clean] || null;
}

export function tabToHash(tab = "explore") {
  return TAB_TO_HASH[tab] || "#/explore";
}

export function modeToTab(mode = "landing") {
  if (mode === "rent_it") return "find";
  if (mode === "give_to_rent") return "host";
  if (mode === "purpose_select") return "workspace";
  return "explore";
}

export function tabToMode(tab = "explore", fallbackMode = "landing") {
  if (tab === "find") return "rent_it";
  if (tab === "host") return "give_to_rent";
  if (tab === "workspace") return "purpose_select";
  if (tab === "bookings") {
    return VALID_MODES.has(fallbackMode) ? fallbackMode : "landing";
  }
  return "landing";
}

export function safeGetSessionItem(key) {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetSessionItem(key, value) {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.setItem(key, String(value));
  } catch {}
}

export function getInitialActiveTab() {
  if (typeof window === "undefined") return "explore";
  const hash = window.location.hash || "";
  if (!isSupabaseAuthHash(hash)) {
    const hashTab = parseTabFromHash(hash);
    if (hashTab) {
      safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, hashTab);
      return hashTab;
    }
  }
  const savedTab = safeGetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB);
  if (savedTab && VALID_TABS.has(savedTab)) {
    return savedTab;
  }
  return "explore";
}

export function hasDeepLinkOrSavedSession() {
  if (typeof window === "undefined") return false;
  if (safeGetSessionItem(STORAGE_KEYS_NAV.INTRO_SEEN) === "true") return true;
  const hash = window.location.hash || "";
  if (!isSupabaseAuthHash(hash) && parseTabFromHash(hash)) return true;
  if (VALID_TABS.has(safeGetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB))) return true;
  return false;
}

export function syncUrlHashForTab(tab, { replace = false } = {}) {
  if (typeof window === "undefined") return;
  const currentHash = window.location.hash || "";
  if (isSupabaseAuthHash(currentHash)) return;
  const targetHash = tabToHash(tab);
  if (currentHash.toLowerCase() === targetHash) return;
  try {
    if (replace && window.history?.replaceState) {
      window.history.replaceState(null, "", targetHash);
    } else {
      window.location.hash = targetHash;
    }
  } catch {}
}
