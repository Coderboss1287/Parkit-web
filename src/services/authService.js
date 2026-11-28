/**
 * PARKIT — Supabase Authentication & Profile Service
 * Production-ready integration with Supabase Auth, PostgreSQL Profiles, and RLS policies.
 */

import { supabase, isSupabaseConfigured } from "../lib/supabase";

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const authService = {
  /**
   * Register a new account with email, password, profile metadata, and role
   */
  async signUp({ fullName, email, mobileNumber, password, confirmPassword, role = "driver" }) {
    if (!isSupabaseConfigured) {
      throw new Error(
        "Supabase configuration is missing. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment."
      );
    }

    const cleanName = fullName?.trim();
    const cleanEmail = email?.trim().toLowerCase();
    const cleanPhone = mobileNumber?.trim() || null;
    const cleanRole = role === "owner" ? "owner" : "driver";

    // 1. Validation
    if (!cleanName) {
      throw new Error("Please enter your full name.");
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid email address.");
    }
    if (!password || password.length < 6) {
      throw new Error("Password must be at least 6 characters long.");
    }
    if (confirmPassword && password !== confirmPassword) {
      throw new Error("Passwords do not match. Please ensure both fields are identical.");
    }

    // 2. Call Supabase Auth SignUp
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: "https://coderboss1287.github.io/Parkit-web/",
        data: {
          full_name: cleanName,
          mobile_number: cleanPhone,
          role: cleanRole
        }
      }
    });

    if (error) {
      // Clean, user-friendly error translations
      if (error.message?.toLowerCase().includes("already registered") || error.status === 400 && error.message?.includes("User")) {
        throw new Error("Email is already registered. Please log in instead.");
      }
      throw new Error(error.message || "Registration failed. Please try again.");
    }

    // 3. Email verification detection
    const isEmailVerificationRequired = data.user && !data.session;

    return {
      user: data.user,
      session: data.session,
      isEmailVerificationRequired,
      message: isEmailVerificationRequired
        ? "Registration successful. Please verify your email."
        : "Account created successfully!"
    };
  },

  /**
   * Sign in existing user with email and password
   */
  async signIn(email, password) {
    if (!isSupabaseConfigured) {
      throw new Error(
        "Supabase configuration is missing. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment."
      );
    }

    const cleanEmail = email?.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid email address.");
    }
    if (!password) {
      throw new Error("Password is required to log in.");
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password
    });

    if (error) {
      if (error.message?.toLowerCase().includes("invalid login credentials")) {
        throw new Error("Incorrect email or password. Please try again.");
      }
      if (error.message?.toLowerCase().includes("email not confirmed")) {
        throw new Error("Email address has not been verified yet. Please check your inbox for the verification link.");
      }
      throw new Error(error.message || "Authentication failed. Please try again.");
    }

    // Retrieve the user's trusted profile from public.profiles
    let profile = null;
    try {
      const { data: profileRow } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", data.user.id)
        .maybeSingle();

      profile = profileRow;
    } catch (err) {
      console.warn("Could not retrieve profile record:", err);
    }

    // Fall back to user_metadata if profile row is still provisioning
    if (!profile) {
      profile = {
        id: data.user.id,
        full_name: data.user.user_metadata?.full_name || "PARKIT User",
        email: data.user.email,
        mobile_number: data.user.user_metadata?.mobile_number || null,
        role: data.user.user_metadata?.role || "driver"
      };
    }

    return {
      user: data.user,
      session: data.session,
      profile
    };
  },

  /**
   * Log out the current user and destroy active session
   */
  async signOut() {
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message || "Failed to sign out.");
  },

  /**
   * Send password reset email with secure redirect link
   */
  async resetPasswordForEmail(email) {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase configuration is missing.");
    }
    const cleanEmail = email?.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid email address.");
    }

    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: "https://coderboss1287.github.io/Parkit-web/"
    });

    if (error) throw new Error(error.message || "Failed to send reset link.");
    return { success: true, message: "Password reset instructions sent to your email." };
  },

  /**
   * Update password for an authenticated or recovering user
   */
  async updatePassword(newPassword) {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase configuration is missing.");
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error("New password must be at least 6 characters long.");
    }

    const { data, error } = await supabase.auth.updateUser({
      password: newPassword
    });

    if (error) throw new Error(error.message || "Failed to update password.");
    return { success: true, user: data.user };
  },

  /**
   * Google OAuth Sign-in with redirect callback
   */
  async signInWithGoogle() {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase configuration is missing.");
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: "https://coderboss1287.github.io/Parkit-web/"
      }
    });

    if (error) throw new Error(error.message || "Google sign in failed.");
    return data;
  },

  /**
   * Fetch current session & profile
   */
  async getCurrentProfile() {
    if (!isSupabaseConfigured) return null;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    return profile || {
      id: user.id,
      full_name: user.user_metadata?.full_name || "PARKIT User",
      email: user.email,
      mobile_number: user.user_metadata?.mobile_number || null,
      role: user.user_metadata?.role || "driver"
    };
  }
};

export default authService;

