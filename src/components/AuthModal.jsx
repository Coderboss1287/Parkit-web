import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Lock,
  Mail,
  User,
  Phone,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowRight,
  Car,
  Building2,
  KeyRound,
  Info
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import ParkitLogo from "./ParkitLogo";

export default function AuthModal({ isOpen, onClose, initialMode }) {
  const { user, login, signup, authInitialMode } = useApp();
  const {
    isSupabaseConfigured,
    resetPassword,
    updatePassword,
    signInWithGoogle,
    isPasswordRecovery,
    setIsPasswordRecovery
  } = useAuth();

  // 'signup' (primary default) | 'login' | 'forgot' | 'recovery'
  const [authMode, setAuthMode] = useState("signup");
  const [role, setRole] = useState("driver"); // 'driver' | 'owner'

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: ""
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [showForgotSuccess, setShowForgotSuccess] = useState(false);
  const [showVerificationBanner, setShowVerificationBanner] = useState(false);

  // Sync mode with props / context when opened
  useEffect(() => {
    if (isOpen) {
      if (isPasswordRecovery) {
        setAuthMode("recovery");
      } else {
        setAuthMode(initialMode || authInitialMode || "signup");
      }
      setErrorMessage("");
      setSuccessMessage("");
      setShowVerificationBanner(false);
      setIsSubmitting(false);
    }
  }, [isOpen, initialMode, authInitialMode, isPasswordRecovery]);

  if (!isOpen) return null;

  const passwordsMatch =
    formData.confirmPassword.length > 0 &&
    formData.password === formData.confirmPassword;
  const passwordsDiffer =
    formData.confirmPassword.length > 0 &&
    formData.password !== formData.confirmPassword;

  const validateEmail = (email) => {
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage("");
    setIsGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMessage(err.message || "Google Sign-In failed. Please try again.");
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setShowVerificationBanner(false);

    // 1. Password Reset Request Mode
    if (authMode === "forgot") {
      if (!validateEmail(formData.email)) {
        setErrorMessage("Please enter a valid email address.");
        return;
      }
      setIsSubmitting(true);
      try {
        await resetPassword(formData.email);
        setShowForgotSuccess(true);
      } catch (err) {
        setErrorMessage(err.message || "Failed to send reset link. Please try again.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 2. Password Recovery / Update Mode
    if (authMode === "recovery") {
      if (!formData.password || formData.password.length < 6) {
        setErrorMessage("New password must be at least 6 characters long.");
        return;
      }
      if (formData.password !== formData.confirmPassword) {
        setErrorMessage("Passwords do not match. Please ensure both fields are identical.");
        return;
      }
      setIsSubmitting(true);
      try {
        await updatePassword(formData.password);
        setSuccessMessage("Your password has been successfully updated! You can now log in.");
        setTimeout(() => {
          setAuthMode("login");
          if (setIsPasswordRecovery) setIsPasswordRecovery(false);
        }, 2000);
      } catch (err) {
        setErrorMessage(err.message || "Failed to update password. Please try again.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 3. Sign Up Mode
    if (authMode === "signup") {
      if (!formData.name?.trim()) {
        setErrorMessage("Please enter your full name.");
        return;
      }
      if (!validateEmail(formData.email)) {
        setErrorMessage("Please enter a valid email address.");
        return;
      }
      if (formData.password.length < 6) {
        setErrorMessage("Password must be at least 6 characters long.");
        return;
      }
      if (formData.password.length > 128) {
        setErrorMessage("Password cannot exceed 128 characters.");
        return;
      }
      if (formData.password !== formData.confirmPassword) {
        setErrorMessage("Passwords do not match. Please ensure both fields are identical.");
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await signup({
          name: formData.name.trim(),
          email: formData.email.trim().toLowerCase(),
          phone: formData.phone?.trim() || null,
          password: formData.password,
          confirmPassword: formData.confirmPassword,
          role: role
        });

        if (result?.isEmailVerificationRequired) {
          setShowVerificationBanner(true);
          setSuccessMessage("Registration successful. Please verify your email.");
        } else {
          setSuccessMessage(`Account created successfully! Welcome to PARKIT.`);
        }
      } catch (err) {
        setErrorMessage(err.message || "Registration failed. Please try again.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 4. Login Mode
    if (authMode === "login") {
      if (!validateEmail(formData.email)) {
        setErrorMessage("Please enter a valid email address.");
        return;
      }
      if (!formData.password) {
        setErrorMessage("Password is required to log in.");
        return;
      }

      setIsSubmitting(true);
      try {
        await login({
          email: formData.email.trim().toLowerCase(),
          password: formData.password
        });
      } catch (err) {
        setErrorMessage(err.message || "Authentication failed. Please check your credentials.");
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-auto max-h-[94vh] flex flex-col"
        >
          {/* Top Banner */}
          <div className="bg-gradient-to-r from-parkit-royal to-parkit-sky px-5 sm:px-6 py-4 text-white flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-white/10 p-1 flex items-center justify-center">
                  <ParkitLogo className="w-full h-full object-contain" />
                </div>
                <span className="font-extrabold text-lg tracking-tight">PARKIT</span>
              </div>
              {user ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4 text-white" />
                </button>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold uppercase tracking-wider text-cyan-100">
                  Account Required
                </span>
              )}
            </div>
            <p className="text-xs text-cyan-100 mt-1.5 flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-parkit-green" />
              <span>Verified Account Authentication</span>
            </p>
          </div>

          <div className="p-5 sm:p-6 overflow-y-auto">
            {/* Header Titles */}
            <div className="mb-4 text-center">
              <h2 className="text-xl sm:text-2xl font-black text-parkit-dark tracking-tight">
                {authMode === "forgot"
                  ? "Reset Your Password"
                  : authMode === "recovery"
                  ? "Update Password"
                  : authMode === "signup"
                  ? "Create Your Account"
                  : "Welcome to PARKIT"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {authMode === "signup" && "New users must sign up before logging in"}
                {authMode === "login" && "Enter your registered email and password to log in"}
                {authMode === "forgot" && "Enter your registered email to receive a password reset link"}
                {authMode === "recovery" && "Choose a strong new password to secure your account"}
              </p>
            </div>

            {/* Verification Required Banner */}
            {showVerificationBanner && (
              <div className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-xs text-amber-900 animate-fade-in shadow-sm">
                <Mail className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1 leading-relaxed">
                  <p className="font-bold text-sm text-amber-950">Registration successful. Please verify your email.</p>
                  <p className="mt-1 text-amber-800">
                    A confirmation link has been dispatched to <strong>{formData.email}</strong>. Please check your inbox (and spam folder) and click the link to activate your account.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("login");
                      setShowVerificationBanner(false);
                    }}
                    className="mt-2.5 inline-flex items-center gap-1 font-bold text-parkit-royal hover:underline"
                  >
                    Proceed to Login →
                  </button>
                </div>
              </div>
            )}

            {/* Error Banner with helpful action link */}
            {errorMessage && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-700 animate-fade-in">
                <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1 leading-relaxed">
                  <span className="font-semibold">{errorMessage}</span>
                  {errorMessage.includes("Account not found") && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("signup");
                        setErrorMessage("");
                      }}
                      className="block mt-1 font-bold text-parkit-royal hover:underline"
                    >
                      Click here to sign up for a new account →
                    </button>
                  )}
                  {errorMessage.includes("already registered") && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("login");
                        setErrorMessage("");
                      }}
                      className="block mt-1 font-bold text-parkit-royal hover:underline"
                    >
                      Click here to log in instead →
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Success Banner */}
            {successMessage && !showVerificationBanner && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-xs text-emerald-800 animate-fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span className="font-semibold">{successMessage}</span>
              </div>
            )}

            {/* Forgot Password Success State */}
            {showForgotSuccess ? (
              <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl text-center text-emerald-900 text-sm space-y-2">
                <ShieldCheck className="w-10 h-10 text-emerald-600 mx-auto" />
                <p className="font-black text-base">Check Your Inbox</p>
                <p className="text-xs text-emerald-700">
                  Password reset instructions have been sent to <strong>{formData.email}</strong>. Click the link in that email to create a new password.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotSuccess(false);
                    setAuthMode("login");
                  }}
                  className="mt-3 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
                >
                  Return to Login
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {/* ROLE SELECTOR (Sign Up only) */}
                {authMode === "signup" && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      I want to <span className="text-rose-500">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {/* Driver Option */}
                      <button
                        type="button"
                        onClick={() => setRole("driver")}
                        className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 ${
                          role === "driver"
                            ? "border-parkit-royal bg-blue-50/70 ring-2 ring-parkit-royal/20"
                            : "border-slate-200 hover:border-slate-300 bg-slate-50/50"
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            role === "driver"
                              ? "bg-parkit-royal text-white"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          <Car className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 leading-tight">Driver / Renter</p>
                          <p className="text-[10px] text-slate-500 truncate mt-0.5">Find & rent parking</p>
                        </div>
                      </button>

                      {/* Space Owner Option */}
                      <button
                        type="button"
                        onClick={() => setRole("owner")}
                        className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 ${
                          role === "owner"
                            ? "border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/20"
                            : "border-slate-200 hover:border-slate-300 bg-slate-50/50"
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            role === "owner"
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 leading-tight">Space Owner</p>
                          <p className="text-[10px] text-slate-500 truncate mt-0.5">List & monetize space</p>
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {/* 1. Full Name (Sign Up only) */}
                {authMode === "signup" && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        maxLength={80}
                        disabled={isSubmitting}
                        value={formData.name}
                        onChange={(e) => {
                          setFormData({ ...formData, name: e.target.value });
                          if (errorMessage) setErrorMessage("");
                        }}
                        placeholder="e.g. Dhruv Sawangikar"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white transition disabled:opacity-60"
                      />
                    </div>
                  </div>
                )}

                {/* 2. Email Address (Sign Up, Login, Forgot) */}
                {authMode !== "recovery" && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        maxLength={254}
                        disabled={isSubmitting}
                        value={formData.email}
                        onChange={(e) => {
                          setFormData({ ...formData, email: e.target.value });
                          if (errorMessage) setErrorMessage("");
                        }}
                        placeholder="dhruvsawangikar1287@gmail.com"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white transition disabled:opacity-60"
                      />
                    </div>
                  </div>
                )}

                {/* 3. Mobile Number (Sign Up only) */}
                {authMode === "signup" && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Mobile Number <span className="text-slate-400 font-normal lowercase">(optional)</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        maxLength={20}
                        disabled={isSubmitting}
                        value={formData.phone}
                        onChange={(e) => {
                          setFormData({ ...formData, phone: e.target.value });
                          if (errorMessage) setErrorMessage("");
                        }}
                        placeholder="8169312023"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white transition disabled:opacity-60"
                      />
                    </div>
                  </div>
                )}

                {/* 4. Password */}
                {authMode !== "forgot" && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                        {authMode === "recovery" ? "New Password" : "Password"}{" "}
                        <span className="text-rose-500">*</span>
                      </label>
                      {authMode === "login" && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("forgot");
                            setErrorMessage("");
                          }}
                          className="text-[11px] text-parkit-royal hover:underline font-semibold"
                        >
                          Forgot Password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        maxLength={128}
                        disabled={isSubmitting}
                        value={formData.password}
                        onChange={(e) => {
                          setFormData({ ...formData, password: e.target.value });
                          if (errorMessage) setErrorMessage("");
                        }}
                        placeholder="•••••••• (min 6 characters)"
                        className="w-full pl-10 pr-11 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-parkit-sky focus:bg-white transition disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {/* 5. Confirm Password (Sign Up & Recovery) */}
                {(authMode === "signup" || authMode === "recovery") && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                        Confirm {authMode === "recovery" ? "New Password" : "Password"}{" "}
                        <span className="text-rose-500">*</span>
                      </label>
                      {passwordsMatch && (
                        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Match
                        </span>
                      )}
                      {passwordsDiffer && (
                        <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 text-rose-600" /> Mismatch
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showConfirmPassword ? "text" : "password"}
                        required
                        minLength={6}
                        maxLength={128}
                        disabled={isSubmitting}
                        value={formData.confirmPassword}
                        onChange={(e) => {
                          setFormData({ ...formData, confirmPassword: e.target.value });
                          if (errorMessage) setErrorMessage("");
                        }}
                        placeholder="Re-enter password"
                        className={`w-full pl-10 pr-11 py-2.5 bg-slate-50 border rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:bg-white transition disabled:opacity-60 ${
                          passwordsDiffer
                            ? "border-rose-300 focus:ring-rose-400"
                            : passwordsMatch
                            ? "border-emerald-300 focus:ring-emerald-400"
                            : "border-slate-200 focus:ring-parkit-sky"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1"
                        aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {/* Primary Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 bg-gradient-to-r from-parkit-royal to-parkit-sky hover:from-[#064294] hover:to-[#2298d4] text-white font-bold rounded-xl shadow-glow-royal transition active:scale-[0.99] flex items-center justify-center gap-2 disabled:opacity-60 mt-2 text-xs sm:text-sm"
                >
                  {isSubmitting ? (
                    <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : null}
                  {authMode === "signup" && "Create Free Account"}
                  {authMode === "login" && "Login to Account"}
                  {authMode === "forgot" && "Send Reset Link"}
                  {authMode === "recovery" && "Update Password & Sign In"}
                  {!isSubmitting && <ArrowRight className="w-4 h-4 ml-0.5" />}
                </button>

                {/* Social Sign-In: Continue with Google (for signup and login) */}
                {(authMode === "signup" || authMode === "login") && (
                  <div className="pt-2">
                    <div className="relative flex items-center justify-center my-3">
                      <div className="border-t border-slate-200 w-full" />
                      <span className="bg-white px-3 text-[10px] font-bold tracking-wider text-slate-400 uppercase relative">
                        or
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isGoogleSubmitting}
                      onClick={handleGoogleSignIn}
                      className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-700 flex items-center justify-center gap-2.5 transition shadow-sm active:scale-[0.99] disabled:opacity-60"
                    >
                      {/* Google Multi-Color SVG Icon */}
                      <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                      <span>
                        {isGoogleSubmitting ? "Connecting to Google..." : "Continue with Google"}
                      </span>
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Toggle Modes Footer */}
            <div className="mt-4 pt-3 border-t border-slate-100 text-center text-xs text-slate-500">
              {authMode === "signup" && (
                <p>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("login");
                      setErrorMessage("");
                      setSuccessMessage("");
                      setShowVerificationBanner(false);
                    }}
                    className="text-parkit-royal font-bold hover:underline"
                  >
                    Log in here
                  </button>
                </p>
              )}
              {authMode === "login" && (
                <p>
                  Don't have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("signup");
                      setErrorMessage("");
                      setSuccessMessage("");
                      setShowVerificationBanner(false);
                    }}
                    className="text-parkit-royal font-bold hover:underline ml-1"
                  >
                    Sign Up Free
                  </button>
                </p>
              )}
              {(authMode === "forgot" || authMode === "recovery") && (
                <p>
                  Remembered your password?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("login");
                      setErrorMessage("");
                      setSuccessMessage("");
                    }}
                    className="text-parkit-royal font-bold hover:underline"
                  >
                    Back to Login
                  </button>
                </p>
              )}
            </div>

            {/* Supabase Status Note if not configured */}
            {!isSupabaseConfigured && (
              <div className="mt-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-[11px] text-slate-500">
                <Info className="w-3.5 h-3.5 text-parkit-sky flex-shrink-0" />
                <span className="truncate">
                  Add <code>VITE_SUPABASE_URL</code> & <code>VITE_SUPABASE_ANON_KEY</code> to enable live cloud sync.
                </span>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
