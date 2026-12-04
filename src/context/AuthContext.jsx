/**
 * PARKIT — Supabase AuthContext
 * Central authentication provider with session persistence, profile sync, and RLS checks.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { authService } from "../services/authService";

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
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  // Fetch trusted profile from Supabase PostgreSQL
  const fetchProfile = useCallback(async (authUser) => {
    if (!authUser || !isSupabaseConfigured) {
      setProfile(null);
      return null;
    }

    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", authUser.id)
        .maybeSingle();

      if (error) {
        console.warn("[Auth] Failed to load profile from database:", error.message);
      }

      if (data) {
        setProfile(data);
        return data;
      }
    } catch (err) {
      console.warn("[Auth] Profile query exception:", err);
    }

    // Fallback to auth user metadata if database row is still synchronizing (never elevate beyond driver/owner)
    const fallbackRole = authUser.user_metadata?.role === "owner" ? "owner" : "driver";
    const fallbackProfile = {
      id: authUser.id,
      full_name: authUser.user_metadata?.full_name || "PARKIT User",
      email: authUser.email,
      mobile_number: authUser.user_metadata?.mobile_number || null,
      role: fallbackRole
    };
    setProfile(fallbackProfile);
    return fallbackProfile;
  }, []);

  // Listen to Supabase auth state changes and manage session lifecycle
  useEffect(() => {
    let isMounted = true;

    async function initializeAuth() {
      if (!isSupabaseConfigured) {
        clearStaleUserStorage();
        setSession(null);
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        if (isMounted) {
          setSession(initialSession || null);
          setUser(initialSession?.user || null);
          if (initialSession?.user) {
            await fetchProfile(initialSession.user);
          } else {
            setProfile(null);
            clearStaleUserStorage();
          }
        }
      } catch (err) {
        console.error("[Auth] Initial session check error:", err);
        if (isMounted) {
          setSession(null);
          setUser(null);
          setProfile(null);
          clearStaleUserStorage();
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    initializeAuth();

    // Single onAuthStateChange subscription
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!isMounted) return;

      const sessionUser = currentSession?.user || null;
      setSession(currentSession || null);
      setUser(sessionUser);

      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
      }

      if (sessionUser) {
        if (
          event === "SIGNED_IN" ||
          event === "INITIAL_SESSION" ||
          event === "TOKEN_REFRESHED" ||
          event === "USER_UPDATED"
        ) {
          await fetchProfile(sessionUser);
        }
      } else {
        setProfile(null);
        clearStaleUserStorage();
        if (event === "SIGNED_OUT") {
          setIsPasswordRecovery(false);
        }
      }
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [fetchProfile]);

  // Auth Operations
  const signUp = async (payload) => {
    const result = await authService.signUp(payload);
    if (result.user && result.session) {
      setUser(result.user);
      setSession(result.session);
      await fetchProfile(result.user);
    }
    return result;
  };

  const signIn = async (email, password) => {
    const result = await authService.signIn(email, password);
    setUser(result.user);
    setSession(result.session);
    setProfile(result.profile);
    return result;
  };

  const signOut = async () => {
    await authService.signOut();
    clearStaleUserStorage();
    setUser(null);
    setSession(null);
    setProfile(null);
  };

  const resetPassword = async (email) => {
    return await authService.resetPasswordForEmail(email);
  };

  const updatePassword = async (newPassword) => {
    const res = await authService.updatePassword(newPassword);
    setIsPasswordRecovery(false);
    return res;
  };

  const signInWithGoogle = async () => {
    return await authService.signInWithGoogle();
  };

  const refreshProfile = async () => {
    if (user) {
      return await fetchProfile(user);
    }
  };

  // Role permissions (database profile authoritative; metadata fallback strictly clamped)
  const fallbackMetaRole = user?.user_metadata?.role === "owner" ? "owner" : "driver";
  const role = profile?.role || fallbackMetaRole;
  const isDriver = role === "driver";
  const isOwner = role === "owner";
  const isAuthenticated = Boolean(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        loading,
        role,
        isDriver,
        isOwner,
        isAuthenticated,
        isPasswordRecovery,
        setIsPasswordRecovery,
        signUp,
        signIn,
        signOut,
        resetPassword,
        updatePassword,
        signInWithGoogle,
        refreshProfile,
        isSupabaseConfigured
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

