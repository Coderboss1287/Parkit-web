/**
 * PARKIT — Supabase AuthContext
 * Central authentication provider with session persistence, profile sync, and RLS checks.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { authService } from "../services/authService";

const AuthContext = createContext(null);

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

    // Fallback to auth user metadata if database row is still synchronizing
    const fallbackProfile = {
      id: authUser.id,
      full_name: authUser.user_metadata?.full_name || "PARKIT User",
      email: authUser.email,
      mobile_number: authUser.user_metadata?.mobile_number || null,
      role: authUser.user_metadata?.role || "driver"
    };
    setProfile(fallbackProfile);
    return fallbackProfile;
  }, []);

  // Listen to Supabase auth state changes and manage session lifecycle
  useEffect(() => {
    let isMounted = true;

    async function initializeAuth() {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }

      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        if (isMounted) {
          setSession(initialSession);
          setUser(initialSession?.user || null);
          if (initialSession?.user) {
            await fetchProfile(initialSession.user);
          }
        }
      } catch (err) {
        console.error("[Auth] Initial session check error:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    initializeAuth();

    // Single onAuthStateChange subscription
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!isMounted) return;

      setSession(currentSession);
      setUser(currentSession?.user || null);

      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
      }

      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        if (currentSession?.user) {
          await fetchProfile(currentSession.user);
        }
      } else if (event === "SIGNED_OUT") {
        setProfile(null);
        setIsPasswordRecovery(false);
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

  // Role permissions
  const role = profile?.role || user?.user_metadata?.role || "driver";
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

