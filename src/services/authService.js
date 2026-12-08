/**
 * PARKIT — Supabase Authentication & Profile Service
 * Production-ready integration with Supabase Auth, PostgreSQL Profiles, and RLS policies.
 */

import { supabase, isSupabaseConfigured } from "../lib/supabase";
import {
  sanitizeText,
  sanitizePhone,
  isValidOptionalPhone,
  enforceActionCooldown,
  validateMinimumAge
} from "../utils/security";

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PRODUCTION_REDIRECT_URL = "https://coderboss1287.github.io/Parkit-web/";

function getAllowedAuthRedirectUrl() {
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  ) {
    return `${window.location.origin}/Parkit-web/`;
  }
  return PRODUCTION_REDIRECT_URL;
}

export const authService = {
  /**
   * Register a new account with email, password, profile metadata, and role
   */
  async signUp({ fullName, email, birthDate, mobileNumber, password, confirmPassword, role = "driver" }) {
    if (!isSupabaseConfigured) {
      throw new Error(
        "Supabase configuration is missing. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment."
      );
    }

    enforceActionCooldown("auth_signup", 1500);

    const ageCheck = validateMinimumAge(birthDate, 13);
    if (!ageCheck.valid) {
      throw new Error(ageCheck.message);
    }

    const cleanName = sanitizeText(fullName, { maxLength: 80 });
    const cleanEmail = sanitizeText(email, { maxLength: 254 }).toLowerCase();
    const cleanPhone = mobileNumber ? sanitizePhone(mobileNumber) : null;
    // Never allow client registration to self-assign elevated roles
    const cleanRole = role === "owner" ? "owner" : "driver";

    // 1. Validation
    if (!cleanName || cleanName.length < 2) {
      throw new Error("Please enter your full name (at least 2 characters).");
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid email address.");
    }
    if (cleanPhone && !isValidOptionalPhone(cleanPhone)) {
      throw new Error("Please enter a valid mobile number (7 to 15 digits).");
    }
    if (!password || typeof password !== "string" || password.length < 6 || password.length > 128) {
      throw new Error("Password must be between 6 and 128 characters.");
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      throw new Error("Passwords do not match. Please ensure both fields are identical.");
    }

    // 2. Call Supabase Auth SignUp
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: getAllowedAuthRedirectUrl(),
        data: {
          full_name: cleanName,
          mobile_number: cleanPhone || null,
          birth_date: ageCheck.normalizedBirthDate,
          age_verified: true,
          role: cleanRole
        }
      }
    });

    if (error) {
      if (error.message?.toLowerCase().includes("already registered") || (error.status === 400 && error.message?.includes("User"))) {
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

    enforceActionCooldown("auth_signin", 1500);

    const cleanEmail = sanitizeText(email, { maxLength: 254 }).toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid email address.");
    }
    if (!password || typeof password !== "string" || password.length > 128) {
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
    } catch {}

    // Fall back to verified metadata if profile row is still synchronizing
    if (!profile) {
      const metaRole = data.user.user_metadata?.role === "owner" ? "owner" : "driver";
      profile = {
        id: data.user.id,
        full_name: data.user.user_metadata?.full_name || "PARKIT User",
        email: data.user.email,
        mobile_number: data.user.user_metadata?.mobile_number || null,
        role: metaRole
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

    enforceActionCooldown("auth_reset_password", 15000);

    const cleanEmail = sanitizeText(email, { maxLength: 254 }).toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid email address.");
    }

    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: getAllowedAuthRedirectUrl()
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
    if (!newPassword || typeof newPassword !== "string" || newPassword.length < 6 || newPassword.length > 128) {
      throw new Error("New password must be between 6 and 128 characters long.");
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

    enforceActionCooldown("auth_oauth", 3000);

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: getAllowedAuthRedirectUrl()
      }
    });

    if (error) throw new Error(error.message || "Google sign in failed.");
    return data;
  },

  /**
   * Verify active Supabase session (returns session user or null)
   */
  async getVerifiedSessionUser() {
    if (!isSupabaseConfigured) return null;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.user || null;
    } catch {
      return null;
    }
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

    const fallbackRole = user.user_metadata?.role === "owner" ? "owner" : "driver";
    return profile || {
      id: user.id,
      full_name: user.user_metadata?.full_name || "PARKIT User",
      email: user.email,
      mobile_number: user.user_metadata?.mobile_number || null,
      role: fallbackRole
    };
  }
};

export default authService;
