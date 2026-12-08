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
  clearStoredToken
} from "../services/apiClient";

const AuthContext = createContext(null);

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

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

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
