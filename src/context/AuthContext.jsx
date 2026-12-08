/**
 * PARKIT — Cloudflare Worker AuthContext
 * Restores sessions via GET /api/auth/me using localStorage Bearer tokens
 * and clears the stored token strictly on HTTP 401 responses.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  apiClient,
  isApiConfigured,
  getStoredToken,
  setStoredToken,
  clearStoredToken
} from "../services/apiClient";
import { STORAGE_KEYS_NAV, safeSetSessionItem } from "../utils/navigationPersistence";

const AuthContext = createContext(null);

const GOOGLE_PENDING_STORAGE_KEY = "parkit_google_pending";

const STALE_USER_STORAGE_KEYS = [
  "parkit_user_v1",
  "parkit_demo_user",
  "parkit_user",
  "demo_user"
];

function clearStaleUserStorage() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    STALE_USER_STORAGE_KEYS.forEach((key) => {
      window.localStorage.removeItem(key);
    });
  } catch {}
}

// Deduplicate OAuth redirect fragment exchange across React.StrictMode double-mounts
let inFlightGoogleOAuthPromise = null;

function consumeGoogleOAuthRedirect() {
  if (inFlightGoogleOAuthPromise) {
    return inFlightGoogleOAuthPromise;
  }
  if (typeof window === "undefined") return null;

  const rawHash = window.location.hash || "";
  if (!rawHash.includes("access_token=")) {
    const errParams = new URLSearchParams(rawHash.replace(/^#/, ""));
    const oauthErr = errParams.get("error");
    if (oauthErr) {
      try {
        window.sessionStorage.removeItem(GOOGLE_PENDING_STORAGE_KEY);
      } catch {}
      window.location.hash = "#/explore";
      return Promise.reject(
        new Error(
          oauthErr === "access_denied"
            ? "Google sign-in was cancelled."
            : "Google sign-in failed. Please try again."
        )
      );
    }
    return null;
  }

  const hashParams = new URLSearchParams(rawHash.replace(/^#/, ""));
  const accessToken = (hashParams.get("access_token") || "").trim();
  if (!accessToken) {
    return null;
  }

  let pending = { role: "driver", date_of_birth: null };
  try {
    const rawPending = window.sessionStorage.getItem(GOOGLE_PENDING_STORAGE_KEY);
    window.sessionStorage.removeItem(GOOGLE_PENDING_STORAGE_KEY);
    if (rawPending) {
      const parsed = JSON.parse(rawPending);
      if (parsed && typeof parsed === "object") {
        pending = {
          role: parsed.role === "owner" ? "owner" : "driver",
          date_of_birth: parsed.date_of_birth || null
        };
      }
    }
  } catch {}

  inFlightGoogleOAuthPromise = apiClient
    .googleAuth({
      access_token: accessToken,
      role: pending.role,
      ...(pending.date_of_birth ? { date_of_birth: pending.date_of_birth } : {})
    })
    .then((result) => {
      if (result?.token) {
        setStoredToken(result.token);
      }
      safeSetSessionItem(STORAGE_KEYS_NAV.INTRO_SEEN, "true");
      safeSetSessionItem(STORAGE_KEYS_NAV.ACTIVE_TAB, "explore");
      safeSetSessionItem(STORAGE_KEYS_NAV.LAST_MODE, "landing");
      window.location.hash = "#/explore";
      return result;
    })
    .catch((err) => {
      safeSetSessionItem(STORAGE_KEYS_NAV.INTRO_SEEN, "true");
      window.location.hash = "#/explore";
      throw err;
    })
    .finally(() => {
      inFlightGoogleOAuthPromise = null;
    });

  return inFlightGoogleOAuthPromise;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [googleAuthError, setGoogleAuthError] = useState("");

  const clearGoogleAuthError = useCallback(() => {
    setGoogleAuthError("");
  }, []);

  const fetchProfile = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setProfile(null);
      return null;
    }

    if (!isApiConfigured) {
      return null;
    }

    try {
      const data = await apiClient.getMe();
      const loadedUser = data?.user || null;
      setUser(loadedUser);
      setProfile(loadedUser);
      return loadedUser;
    } catch (err) {
      // Clear token strictly on 401 Unauthorized; preserve token across transient network/5xx errors
      if (err?.status === 401) {
        clearStoredToken();
        setUser(null);
        setProfile(null);
        clearStaleUserStorage();
      }
      return null;
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      clearStaleUserStorage();

      const oauthPromise = consumeGoogleOAuthRedirect();
      if (oauthPromise) {
        try {
          const result = await oauthPromise;
          const loadedUser = result?.user || null;
          if (isMounted) {
            setUser(loadedUser);
            setProfile(loadedUser);
            setGoogleAuthError("");
            setLoading(false);
          }
          return;
        } catch (err) {
          if (isMounted) {
            setUser(null);
            setProfile(null);
            setGoogleAuthError(err?.message || "Google sign-in failed. Please try again.");
            setLoading(false);
          }
          return;
        }
      }

      const token = getStoredToken();
      if (!token) {
        if (isMounted) {
          setUser(null);
          setProfile(null);
          setLoading(false);
        }
        return;
      }

      if (!isApiConfigured) {
        if (isMounted) {
          setLoading(false);
        }
        return;
      }

      try {
        const data = await apiClient.getMe();
        const loadedUser = data?.user || null;
        if (isMounted) {
          setUser(loadedUser);
          setProfile(loadedUser);
        }
      } catch (err) {
        // Clear stored token strictly on HTTP 401
        if (err?.status === 401) {
          clearStoredToken();
          clearStaleUserStorage();
          if (isMounted) {
            setUser(null);
            setProfile(null);
          }
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    restoreSession();

    const handleStorageSync = (e) => {
      if (e.key === "parkit_token") {
        if (!e.newValue) {
          setUser(null);
          setProfile(null);
        } else {
          fetchProfile();
        }
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("storage", handleStorageSync);
    }

    return () => {
      isMounted = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleStorageSync);
      }
    };
  }, [fetchProfile]);

  const signUp = async (payload) => {
    const result = await apiClient.signup(payload);
    if (result?.user) {
      setUser(result.user);
      setProfile(result.user);
    }
    return result;
  };

  const signIn = async (email, password) => {
    const result = await apiClient.login(email, password);
    if (result?.user) {
      setUser(result.user);
      setProfile(result.user);
    }
    return result;
  };

  const signInWithGoogle = async (payload) => {
    const result = await apiClient.googleAuth(payload);
    if (result?.user) {
      setUser(result.user);
      setProfile(result.user);
    }
    return result;
  };

  const signOut = async () => {
    apiClient.logout();
    clearStaleUserStorage();
    setUser(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    return fetchProfile();
  };

  const role = profile?.role || user?.role || "driver";
  const isDriver = role === "driver";
  const isOwner = role === "owner";
  const isAuthenticated = Boolean(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        role,
        isDriver,
        isOwner,
        isAuthenticated,
        isApiConfigured,
        googleAuthError,
        clearGoogleAuthError,
        signUp,
        signIn,
        signInWithGoogle,
        signOut,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export default AuthContext;
