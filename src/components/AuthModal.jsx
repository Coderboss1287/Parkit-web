import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Lock,
  Mail,
  User,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Car,
  Building2,
  Loader2,
  Info,
  Calendar
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import ParkitLogo from "./ParkitLogo";
import { validateMinimumAge } from "../utils/security";
import LegalModal from "./LegalModal";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "YOUR_GOOGLE_CLIENT_ID";
const IS_GOOGLE_CLIENT_CONFIGURED = Boolean(
  GOOGLE_CLIENT_ID && GOOGLE_CLIENT_ID !== "YOUR_GOOGLE_CLIENT_ID"
);

export default function AuthModal({
  isOpen,
  onClose,
  initialMode,
  standalone = false,
  onBack
}) {
  const { login, signup, loginWithGoogle, authInitialMode } = useApp();
  const { isApiConfigured } = useAuth();

  // 'login' | 'signup'
  const [authMode, setAuthMode] = useState("login");
  const [role, setRole] = useState("driver"); // 'driver' | 'owner'

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    birthDate: "",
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
  const [isCoppaBlocked, setIsCoppaBlocked] = useState(false);
  const [legalTab, setLegalTab] = useState(null);
  const [googleSdkReady, setGoogleSdkReady] = useState(false);

  const googleBtnRef = useRef(null);
  const authModeRef = useRef(authMode);
  const roleRef = useRef(role);
  const birthDateRef = useRef(formData.birthDate);
  const coppaBlockedRef = useRef(isCoppaBlocked);
  const loginWithGoogleRef = useRef(loginWithGoogle);

  authModeRef.current = authMode;
  roleRef.current = role;
  birthDateRef.current = formData.birthDate;
  coppaBlockedRef.current = isCoppaBlocked;
  loginWithGoogleRef.current = loginWithGoogle;

  // Sync mode with props / context when opened
  useEffect(() => {
    if (isOpen) {
      setAuthMode(initialMode === "signup" || authInitialMode === "signup" ? "signup" : "login");
      setErrorMessage("");
      setSuccessMessage("");
      setShowForgotSuccess(false);
      setShowVerificationBanner(false);
      setIsSubmitting(false);
      setIsCoppaBlocked(false);
    }
  }, [isOpen, initialMode, authInitialMode]);

  // Initialize and render Google Identity Services button on both Sign In and Create Account tabs
  useEffect(() => {
    if (!isOpen || !IS_GOOGLE_CLIENT_CONFIGURED) {
      setGoogleSdkReady(false);
      return;
    }

    let cancelled = false;

    const handleCredentialResponse = async (response) => {
      if (!response?.credential) return;
      setErrorMessage("");
      setSuccessMessage("");

      const currentMode = authModeRef.current;
      if (currentMode === "signup") {
        if (coppaBlockedRef.current) {
          setErrorMessage("Sorry, you are not eligible to create a PARKIT account.");
          return;
        }
        const rawDob = String(birthDateRef.current || "").trim();
        if (rawDob) {
          const ageCheck = validateMinimumAge(rawDob, 13);
          if (!ageCheck.valid) {
            if (ageCheck.code === "UNDER_MINIMUM_AGE") {
              setIsCoppaBlocked(true);
              setFormData((prev) => ({ ...prev, birthDate: "", password: "", confirmPassword: "" }));
            }
            setErrorMessage(ageCheck.message);
            return;
          }
        }
      }

      setIsGoogleSubmitting(true);
      try {
        await loginWithGoogleRef.current(
          currentMode === "signup"
            ? {
                credential: response.credential,
                role: roleRef.current,
                date_of_birth: String(birthDateRef.current || "").trim() || undefined
              }
            : {
                credential: response.credential
              }
        );
      } catch (err) {
        setErrorMessage(err?.message || "Google sign-in failed. Please try again.");
      } finally {
        setIsGoogleSubmitting(false);
      }
    };

    const tryInitGoogleButton = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) {
        return false;
      }
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleCredentialResponse
      });
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        width: 340
      });
      setGoogleSdkReady(true);
      return true;
    };

    if (tryInitGoogleButton()) {
      return () => {
        cancelled = true;
      };
    }

    const timer = setInterval(() => {
      if (tryInitGoogleButton()) {
        clearInterval(timer);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isOpen, authMode]);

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

  const switchTab = (nextMode) => {
    if (isSubmitting) return;
    setAuthMode(nextMode);
    setErrorMessage("");
    setSuccessMessage("");
    setShowForgotSuccess(false);
    setShowVerificationBanner(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setShowVerificationBanner(false);

    // 3. Sign Up Mode
    if (authMode === "signup") {
      if (isCoppaBlocked) {
        setErrorMessage("Sorry, you are not eligible to create a PARKIT account.");
        return;
      }
      if (!formData.name?.trim() || formData.name.trim().length < 2) {
        setErrorMessage("Please enter your full name.");
        return;
      }
      if (!validateEmail(formData.email)) {
        setErrorMessage("Please enter a valid email address.");
        return;
      }
      const ageCheck = validateMinimumAge(formData.birthDate, 13);
      if (!ageCheck.valid) {
        if (ageCheck.code === "UNDER_MINIMUM_AGE") {
          setIsCoppaBlocked(true);
          setFormData((prev) => ({ ...prev, birthDate: "", password: "", confirmPassword: "" }));
        }
        setErrorMessage(ageCheck.message);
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
        setErrorMessage("Passwords do not match. Please check both fields.");
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await signup({
          name: formData.name.trim(),
          email: formData.email.trim().toLowerCase(),
          birthDate: ageCheck.normalizedBirthDate,
          phone: null,
          password: formData.password,
          confirmPassword: formData.confirmPassword,
          role
        });

        if (result?.isEmailVerificationRequired) {
          setShowVerificationBanner(true);
          setSuccessMessage("Registration successful. Please verify your email.");
        } else {
          setSuccessMessage("Account created. Welcome to PARKIT.");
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
        setErrorMessage("Password is required to sign in.");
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

  const isPrimaryTabMode = authMode === "login" || authMode === "signup";

  return (
    <AnimatePresence>
      <div
        className={
          standalone
            ? "min-h-screen bg-[#FFFFFF] flex flex-col justify-between px-4 sm:px-6 py-8 overflow-y-auto"
            : "fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto"
        }
      >
        {standalone && (
          <header className="max-w-5xl mx-auto w-full flex items-center justify-between pb-6 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 flex-shrink-0 flex items-center justify-center">
                <ParkitLogo className="w-full h-full object-contain" />
              </div>
              <span className="text-lg font-bold tracking-tight text-[#0F172A]">PARKIT</span>
            </div>
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="text-xs font-medium text-[#475569] hover:text-[#0F172A] inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Back</span>
              </button>
            )}
          </header>
        )}

        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className={`relative w-full max-w-md bg-[#FFFFFF] rounded-xl border border-[#E2E8F0] shadow-sm overflow-hidden flex flex-col ${
            standalone ? "mx-auto my-8" : "my-auto max-h-[94vh]"
          }`}
        >
          {/* Minimal Card Header */}
          <div className="px-6 pt-5 pb-4 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0F172A] p-1.5 flex items-center justify-center">
                <ParkitLogo className="w-full h-full object-contain" />
              </div>
              <span className="font-semibold text-base tracking-tight text-[#0F172A]">PARKIT</span>
            </div>

            {!standalone && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors duration-150 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4 text-[#475569]" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {/* Animated Sliding Underline Tab Switcher */}
          {isPrimaryTabMode && (
            <div className="px-6 border-b border-[#E2E8F0] bg-[#FFFFFF] flex-shrink-0">
              <div
                className="grid grid-cols-2 gap-4 relative"
                role="tablist"
                aria-label="Authentication mode"
              >
                {[
                  { id: "login", label: "Sign In" },
                  { id: "signup", label: "Create Account" }
                ].map((tab) => {
                  const isActive = authMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => switchTab(tab.id)}
                      className={`relative pb-3 text-sm font-medium transition-colors duration-150 cursor-pointer text-center ${
                        isActive
                          ? "text-[#0F172A]"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      {isActive && (
                        <motion.div
                          layoutId="parkit-auth-tab-underline"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1D4ED8]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto">
            <div className="mb-5">
              <h2 className="text-xl font-semibold text-[#0F172A] tracking-tight">
                {authMode === "forgot"
                  ? "Reset Password"
                  : authMode === "recovery"
                    ? "Update Password"
                    : authMode === "signup"
                      ? "Create your account"
                      : "Sign in to your account"}
              </h2>
              <p className="text-xs text-[#475569] mt-1">
                {authMode === "login" && "Enter your email and password to access PARKIT."}
                {authMode === "signup" && "Fill in your details below to book or list parking spaces."}
                {authMode === "forgot" && "Enter your registered email to receive a password reset link."}
                {authMode === "recovery" && "Choose a new password for your account."}
              </p>
            </div>

            {/* Email Verification Alert */}
            {showVerificationBanner && (
              <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900">
                <Mail className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 leading-relaxed">
                  <p className="font-semibold text-sm text-amber-950">Verify your email address</p>
                  <p className="mt-1 text-amber-800">
                    A confirmation link was sent to <strong>{formData.email}</strong>. Open that link to activate your account, then sign in.
                  </p>
                  <button
                    type="button"
                    onClick={() => switchTab("login")}
                    className="mt-2 inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Go to Sign In →
                  </button>
                </div>
              </div>
            )}

            {/* Inline Validation / Server Error Banner */}
            {errorMessage && (
              <div
                role="alert"
                className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 leading-relaxed">
                  <span className="font-medium">{errorMessage}</span>
                  {errorMessage.includes("Account not found") && (
                    <button
                      type="button"
                      onClick={() => switchTab("signup")}
                      className="block mt-1 font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Create an account →
                    </button>
                  )}
                  {errorMessage.includes("already registered") && (
                    <button
                      type="button"
                      onClick={() => switchTab("login")}
                      className="block mt-1 font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Sign in instead →
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Inline Success Banner */}
            {successMessage && !showVerificationBanner && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2.5 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                <span className="font-medium">{successMessage}</span>
              </div>
            )}

            {/* Forgot Password Confirmation */}
            {showForgotSuccess ? (
              <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-lg text-center text-emerald-900 text-sm space-y-2">
                <ShieldCheck className="w-8 h-8 text-emerald-700 mx-auto" strokeWidth={1.75} />
                <p className="font-semibold text-base text-[#0F172A]">Check your inbox</p>
                <p className="text-xs text-[#475569]">
                  Password reset instructions were sent to <strong className="text-[#0F172A]">{formData.email}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => switchTab("login")}
                  className="mt-3 px-4 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.form
                  key={authMode}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  onSubmit={handleSubmit}
                  className="space-y-4"
                >
                  {/* Account Type Toggle (Sign Up only) */}
                  {authMode === "signup" && (
                    <div>
                      <label className="block text-xs font-medium text-[#475569] mb-1.5">
                        Account Type
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setRole("driver")}
                          className={`p-2.5 rounded-lg border text-left transition-colors duration-150 flex items-center gap-2.5 cursor-pointer ${
                            role === "driver"
                              ? "border-[#1D4ED8] bg-blue-50/50"
                              : "border-[#E2E8F0] hover:bg-slate-50 bg-[#FFFFFF]"
                          }`}
                        >
                          <div
                            className={`w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 ${
                              role === "driver"
                                ? "bg-[#1D4ED8] text-white"
                                : "bg-slate-100 text-[#475569]"
                            }`}
                          >
                            <Car className="w-4 h-4" strokeWidth={1.75} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F172A] leading-tight">Driver</p>
                            <p className="text-[11px] text-[#475569] truncate">Book spots</p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setRole("owner")}
                          className={`p-2.5 rounded-lg border text-left transition-colors duration-150 flex items-center gap-2.5 cursor-pointer ${
                            role === "owner"
                              ? "border-emerald-700 bg-emerald-50/50"
                              : "border-[#E2E8F0] hover:bg-slate-50 bg-[#FFFFFF]"
                          }`}
                        >
                          <div
                            className={`w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 ${
                              role === "owner"
                                ? "bg-emerald-700 text-white"
                                : "bg-slate-100 text-[#475569]"
                            }`}
                          >
                            <Building2 className="w-4 h-4" strokeWidth={1.75} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F172A] leading-tight">Host</p>
                            <p className="text-[11px] text-[#475569] truncate">List parking</p>
                          </div>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Full Name (Sign Up only) */}
                  {authMode === "signup" && (
                    <div>
                      <label htmlFor="auth-full-name" className="block text-xs font-medium text-[#475569] mb-1">
                        Full Name *
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                        <input
                          id="auth-full-name"
                          type="text"
                          required
                          maxLength={80}
                          disabled={isSubmitting}
                          value={formData.name}
                          onChange={(e) => {
                            setFormData({ ...formData, name: e.target.value });
                            if (errorMessage) setErrorMessage("");
                          }}
                          placeholder=""
                          className="w-full pl-9 pr-3 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8] transition-colors duration-150 disabled:opacity-60"
                        />
                      </div>
                    </div>
                  )}

                  {/* Email Address (Sign In, Sign Up, Forgot) */}
                  {authMode !== "recovery" && (
                    <div>
                      <label htmlFor="auth-email" className="block text-xs font-medium text-[#475569] mb-1">
                        Email (Gmail) *
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                        <input
                          id="auth-email"
                          type="email"
                          required
                          autoComplete="email"
                          maxLength={254}
                          disabled={isSubmitting}
                          value={formData.email}
                          onChange={(e) => {
                            setFormData({ ...formData, email: e.target.value });
                            if (errorMessage) setErrorMessage("");
                          }}
                          placeholder=""
                          className="w-full pl-9 pr-3 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8] transition-colors duration-150 disabled:opacity-60"
                        />
                      </div>
                    </div>
                  )}

                  {/* Neutral COPPA Age Gate: Date of Birth (Sign Up only, no minimum age hint) */}
                  {authMode === "signup" && (
                    <div>
                      <label htmlFor="auth-birth-date" className="block text-xs font-medium text-[#475569] mb-1">
                        Date of Birth *
                      </label>
                      <div className="relative">
                        <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                        <input
                          id="auth-birth-date"
                          type="date"
                          required
                          min="1900-01-01"
                          max={new Date().toISOString().split("T")[0]}
                          disabled={isSubmitting || isCoppaBlocked}
                          value={formData.birthDate}
                          onChange={(e) => {
                            setFormData({ ...formData, birthDate: e.target.value });
                            if (errorMessage) setErrorMessage("");
                          }}
                          className="w-full pl-9 pr-3 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8] transition-colors duration-150 disabled:opacity-60"
                        />
                      </div>
                    </div>
                  )}

                  {/* Password (Sign In, Sign Up, Recovery) */}
                  {authMode !== "forgot" && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="auth-password" className="text-xs font-medium text-[#475569]">
                          Password *
                        </label>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                        <input
                          id="auth-password"
                          type={showPassword ? "text" : "password"}
                          required
                          autoComplete={authMode === "login" ? "current-password" : "new-password"}
                          minLength={6}
                          maxLength={128}
                          disabled={isSubmitting}
                          value={formData.password}
                          onChange={(e) => {
                            setFormData({ ...formData, password: e.target.value });
                            if (errorMessage) setErrorMessage("");
                          }}
                          placeholder="min 6 characters"
                          className="w-full pl-9 pr-10 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8] transition-colors duration-150 disabled:opacity-60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#475569] hover:text-[#0F172A] p-1 cursor-pointer"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                          ) : (
                            <Eye className="w-4 h-4" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Confirm Password (Sign Up & Recovery) */}
                  {(authMode === "signup" || authMode === "recovery") && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="auth-confirm-password" className="text-xs font-medium text-[#475569]">
                          {authMode === "recovery" ? "Confirm New Password *" : "Confirm Password *"}
                        </label>
                        {passwordsMatch && (
                          <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Match</span>
                          </span>
                        )}
                        {passwordsDiffer && (
                          <span className="text-[11px] font-medium text-rose-600 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Passwords do not match</span>
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                        <input
                          id="auth-confirm-password"
                          type={showConfirmPassword ? "text" : "password"}
                          required
                          autoComplete="new-password"
                          minLength={6}
                          maxLength={128}
                          disabled={isSubmitting}
                          value={formData.confirmPassword}
                          onChange={(e) => {
                            setFormData({ ...formData, confirmPassword: e.target.value });
                            if (errorMessage) setErrorMessage("");
                          }}
                          placeholder="Re-enter password"
                          className={`w-full pl-9 pr-10 py-2 bg-[#FFFFFF] border rounded-lg text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors duration-150 disabled:opacity-60 ${
                            passwordsDiffer
                              ? "border-rose-300 focus:ring-rose-200 focus:border-rose-400"
                              : passwordsMatch
                                ? "border-emerald-300 focus:ring-emerald-200 focus:border-emerald-500"
                                : "border-[#E2E8F0] focus:ring-blue-600/20 focus:border-[#1D4ED8]"
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#475569] hover:text-[#0F172A] p-1 cursor-pointer"
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                          ) : (
                            <Eye className="w-4 h-4" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Solid Primary Submit Button */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-medium rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 disabled:opacity-60 text-sm cursor-pointer"
                  >
                    {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />}
                    <span>
                      {authMode === "signup" && "Create Account"}
                      {authMode === "login" && "Sign In"}
                      {authMode === "forgot" && "Send Reset Link"}
                      {authMode === "recovery" && "Update Password"}
                    </span>
                    {!isSubmitting && <ArrowRight className="w-4 h-4" strokeWidth={1.75} />}
                  </button>

                  {/* Continue with Google & Legal Policy Notice */}
                  {isPrimaryTabMode && (
                    <div className="pt-1">
                      <div className="relative flex items-center justify-center my-3">
                        <div className="border-t border-[#E2E8F0] w-full" />
                        <span className="bg-[#FFFFFF] px-3 text-xs font-medium text-[#475569] relative">
                          or
                        </span>
                      </div>

                      {IS_GOOGLE_CLIENT_CONFIGURED ? (
                        <div className="space-y-2">
                          <div
                            ref={googleBtnRef}
                            className="flex justify-center min-h-[42px]"
                          />
                          {!googleSdkReady && (
                            <button
                              type="button"
                              disabled
                              className="w-full py-2.5 px-4 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-sm font-medium text-[#475569] flex items-center justify-center gap-2 opacity-75"
                            >
                              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                              <span>Loading Google Sign-In...</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isGoogleSubmitting || isSubmitting}
                          onClick={() =>
                            setErrorMessage(
                              "Configure VITE_GOOGLE_CLIENT_ID in .env to enable Continue with Google."
                            )
                          }
                          className="w-full py-2.5 px-4 bg-[#FFFFFF] hover:bg-slate-50 border border-[#E2E8F0] rounded-lg text-sm font-medium text-[#0F172A] flex items-center justify-center gap-2.5 transition-colors duration-150 disabled:opacity-60 cursor-pointer"
                        >
                          <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
                          <span>Continue with Google</span>
                        </button>
                      )}

                      <p className="mt-3 text-[11px] text-center text-[#475569]">
                        By continuing, you agree to our{" "}
                        <button type="button" onClick={() => setLegalTab("terms")} className="text-[#1D4ED8] hover:underline cursor-pointer">
                          Terms
                        </button>
                        {", "}
                        <button type="button" onClick={() => setLegalTab("privacy")} className="text-[#1D4ED8] hover:underline cursor-pointer">
                          Privacy Policy
                        </button>
                        {", and "}
                        <button type="button" onClick={() => setLegalTab("dmca")} className="text-[#1D4ED8] hover:underline cursor-pointer">
                          DMCA Policy
                        </button>
                        .
                      </p>
                    </div>
                  )}
                </motion.form>
              </AnimatePresence>
            )}

            {/* Footer Link for Forgot / Recovery Mode */}
            {(authMode === "forgot" || authMode === "recovery") && (
              <div className="mt-4 pt-3 border-t border-[#E2E8F0] text-center text-xs text-[#475569]">
                <p>
                  Remembered your password?{" "}
                  <button
                    type="button"
                    onClick={() => switchTab("login")}
                    className="text-[#1D4ED8] font-medium hover:underline cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </p>
              </div>
            )}

            {/* Worker API Status Note if not configured */}
            {!isApiConfigured && (
              <div className="mt-4 p-2.5 bg-slate-50 border border-[#E2E8F0] rounded-lg flex items-center gap-2 text-xs text-[#475569]">
                <Info className="w-4 h-4 text-[#475569] flex-shrink-0" strokeWidth={1.75} />
                <span className="truncate">
                  Configure VITE_API_URL in .env to connect Cloudflare Worker API.
                </span>
              </div>
            )}
          </div>
        </motion.div>

        {standalone && (
          <footer className="max-w-5xl mx-auto w-full pt-6 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#475569]">
            <span>PARKIT</span>
            <span>Secured authentication</span>
          </footer>
        )}
      </div>
      <LegalModal
        isOpen={Boolean(legalTab)}
        initialTab={legalTab || "privacy"}
        onClose={() => setLegalTab(null)}
      />
    </AnimatePresence>
  );
}
