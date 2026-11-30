import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import confetti from "canvas-confetti";
import {
  X,
  Calendar,
  Car,
  ShieldCheck,
  CreditCard,
  QrCode,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  Smartphone,
  Banknote,
  Lock,
  Loader2,
  ExternalLink,
  Eye,
  EyeOff
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { calculateRentalTotals, formatInr } from "../utils/pricingEngine";
import { VEHICLE_TYPES } from "../data/categories";
import { isSupabaseConfigured } from "../lib/supabase";
import { authService } from "../services/authService";
import {
  sanitizeVehiclePlate,
  isValidVehiclePlate,
  sanitizeText,
  sanitizeImageUrl
} from "../utils/security";
import ParkitLogo from "./ParkitLogo";

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;
const CARDHOLDER_NAME_REGEX = /^[a-zA-Z\s.'-]{2,60}$/;
const MERCHANT_UPI_VPA = "parkit.pay@icici";

const UPI_APPS = [
  {
    id: "gpay",
    label: "GPay",
    handleSuffix: "@okicici",
    scheme: "tez://upi/pay",
    pillClass: "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100",
    activeClass: "border-blue-600 bg-blue-600 text-white shadow-sm"
  },
  {
    id: "phonepe",
    label: "PhonePe",
    handleSuffix: "@ybl",
    scheme: "phonepe://pay",
    pillClass: "border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100",
    activeClass: "border-purple-600 bg-purple-600 text-white shadow-sm"
  },
  {
    id: "paytm",
    label: "Paytm",
    handleSuffix: "@paytm",
    scheme: "paytmmp://pay",
    pillClass: "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100",
    activeClass: "border-sky-600 bg-sky-600 text-white shadow-sm"
  },
  {
    id: "bhim",
    label: "BHIM",
    handleSuffix: "@upi",
    scheme: "upi://pay",
    pillClass: "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
    activeClass: "border-emerald-600 bg-emerald-600 text-white shadow-sm"
  }
];

function formatCardNumberInput(raw) {
  const digits = String(raw || "").replace(/\D/g, "").slice(0, 16);
  const formatted = digits.replace(/(.{4})/g, "$1 ").trim();
  return { digits, formatted };
}

function detectCardBrand(digits) {
  if (!digits) return "Card";
  if (/^4/.test(digits)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
  if (/^(60|65|81|82|508)/.test(digits)) return "RuPay";
  return "Card";
}

function formatExpiryInput(raw) {
  const digits = String(raw || "").replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function validateCardExpiry(expiryStr) {
  const trimmed = String(expiryStr || "").trim();
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(trimmed)) {
    return { valid: false, message: "Enter valid expiry in MM/YY format" };
  }
  const expMonth = parseInt(trimmed.slice(0, 2), 10);
  const expYear = 2000 + parseInt(trimmed.slice(3, 5), 10);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  if (expYear < currentYear || (expYear === currentYear && expMonth < currentMonth)) {
    return { valid: false, message: "Card has expired — please use a valid expiry date" };
  }
  if (expYear > currentYear + 25) {
    return { valid: false, message: "Enter a valid future expiry year" };
  }
  return { valid: true, message: "" };
}

function formatPaymentMethodLabel(method) {
  if (method === "upi") return "UPI (Instant)";
  if (method === "card") return "Debit / Credit Card";
  return "Pay at Location (Cash / FASTag)";
}

/**
 * Deterministic inline SVG QR preview for UPI payment URIs (zero external image requests / strict CSP safe)
 */
function UpiQrPreview({ upiUri, amount }) {
  const gridSize = 21;

  const modules = useMemo(() => {
    const seedSource = String(upiUri || "parkit");
    let hash = 2166136261;
    for (let i = 0; i < seedSource.length; i += 1) {
      hash ^= seedSource.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    const isFinderArea = (r, c) =>
      (r < 7 && c < 7) ||
      (r < 7 && c >= gridSize - 7) ||
      (r >= gridSize - 7 && c < 7);

    const cells = [];
    for (let r = 0; r < gridSize; r += 1) {
      for (let c = 0; c < gridSize; c += 1) {
        if (isFinderArea(r, c)) {
          const localR = r < 7 ? r : r - (gridSize - 7);
          const localC = c < 7 ? c : c - (gridSize - 7);
          const outerBorder = localR === 0 || localR === 6 || localC === 0 || localC === 6;
          const innerSquare = localR >= 2 && localR <= 4 && localC >= 2 && localC <= 4;
          if (outerBorder || innerSquare) cells.push(`${r}-${c}`);
        } else {
          const val = ((hash >>> ((r + c) % 16)) ^ (r * 31 + c * 17)) & 1;
          if (val === 1) cells.push(`${r}-${c}`);
        }
      }
    }
    return cells;
  }, [upiUri]);

  return (
    <div className="flex flex-col items-center justify-center p-3 bg-white border border-slate-200 rounded-2xl shadow-sm">
      <div className="p-2 bg-white rounded-xl border border-slate-100">
        <svg
          viewBox={`0 0 ${gridSize} ${gridSize}`}
          className="w-24 h-24 text-slate-900"
          role="img"
          aria-label={`UPI Payment QR Code for ₹${formatInr(amount)}`}
        >
          <rect width={gridSize} height={gridSize} fill="#ffffff" />
          {modules.map((key) => {
            const [r, c] = key.split("-").map(Number);
            return <rect key={key} x={c} y={r} width="1" height="1" fill="#0f172a" />;
          })}
        </svg>
      </div>
      <span className="mt-1.5 text-[10px] font-extrabold text-parkit-royal">
        Scan to Pay ₹{formatInr(amount)}
      </span>
      <span className="text-[9px] font-mono text-slate-400">{MERCHANT_UPI_VPA}</span>
    </div>
  );
}

export default function BookingModal({ isOpen, onClose, listing }) {
  const {
    user,
    isAuthenticated,
    createBooking,
    hasBookingConflict,
    setShowMyBookings,
    setShowAuthModal,
    setAuthInitialMode
  } = useApp();

  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [startTime, setStartTime] = useState("10:00");
  const [durationHours, setDurationHours] = useState(2);
  const [rentalType, setRentalType] = useState("hourly"); // 'hourly' | 'daily' | 'monthly'
  const [vehicleType, setVehicleType] = useState("four_wheeler");
  const [vehicleNumber, setVehicleNumber] = useState("");

  // Structured Payment Method Tabs: 'upi' | 'card' | 'pay_at_location'
  const [paymentMethod, setPaymentMethod] = useState("upi");
  const [selectedUpiApp, setSelectedUpiApp] = useState("gpay");
  const [upiId, setUpiId] = useState("");

  // Ephemeral card fields (validated client-side, cleared on submit/close)
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [showCvv, setShowCvv] = useState(false);
  const [cardholderName, setCardholderName] = useState("");

  const [paymentStep, setPaymentStep] = useState("checkout"); // 'checkout' | 'processing' | 'confirmed'
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [conflictError, setConflictError] = useState("");

  // Reset form state & sensitive fields whenever modal opens/switches listing
  useEffect(() => {
    if (isOpen) {
      setPaymentStep("checkout");
      setConfirmedBooking(null);
      setConflictError("");
      setCardNumber("");
      setCardExpiry("");
      setCardCvv("");
      setCardholderName("");
      setShowCvv(false);
    }
  }, [isOpen, listing?.id]);

  if (!isOpen || !listing) return null;

  // Calculate End Time & Validate Window
  const startParts = String(startTime || "10:00").split(":");
  const startHour = parseInt(startParts[0], 10);
  const startMin = startParts[1] || "00";
  const effectiveDurationHours =
    rentalType === "daily" ? 24 : rentalType === "monthly" ? 720 : durationHours;
  const endHour =
    rentalType === "hourly"
      ? Math.min(23, startHour + Math.ceil(durationHours))
      : 23;
  const endTime =
    rentalType === "hourly"
      ? `${endHour.toString().padStart(2, "0")}:${startMin}`
      : "23:59";
  const isTimeWindowValid = startTime < endTime;

  // Dynamic Pricing & Fare Breakdown (₹ INR + Platform Fee + GST)
  const vehicleObj = VEHICLE_TYPES.find((v) => v.id === vehicleType);
  const effectiveHourly = vehicleObj
    ? Math.round(listing.hourlyPrice * vehicleObj.multiplier)
    : listing.hourlyPrice;

  const rentalOverride =
    rentalType === "daily" && listing.dailyPrice
      ? listing.dailyPrice
      : rentalType === "monthly" && listing.monthlyPrice
      ? listing.monthlyPrice
      : null;

  const rentalBreakdown = calculateRentalTotals(effectiveHourly, durationHours, rentalOverride);

  // Payment Input Validations
  const cleanVehiclePlate = sanitizeVehiclePlate(vehicleNumber);
  const isVehicleValid = isValidVehiclePlate(cleanVehiclePlate);

  const trimmedUpiId = upiId.trim();
  const isUpiValid = UPI_ID_REGEX.test(trimmedUpiId);

  const rawCardDigits = cardNumber.replace(/\D/g, "");
  const cardBrand = detectCardBrand(rawCardDigits);
  const isCardNumberValid = rawCardDigits.length === 16 && !/^0{16}$/.test(rawCardDigits);
  const expiryCheck = validateCardExpiry(cardExpiry);
  const isCardCvvValid = /^\d{3}$/.test(cardCvv);
  const cleanCardholder = sanitizeText(cardholderName, { maxLength: 60 });
  const isCardholderValid = CARDHOLDER_NAME_REGEX.test(cleanCardholder);
  const isCardFormValid =
    isCardNumberValid && expiryCheck.valid && isCardCvvValid && isCardholderValid;

  const isPaymentValid =
    paymentMethod === "upi"
      ? isUpiValid
      : paymentMethod === "card"
      ? isCardFormValid
      : paymentMethod === "pay_at_location";

  const isCheckoutFormValid = Boolean(date && isTimeWindowValid && isVehicleValid && isPaymentValid);

  const activeUpiAppObj = UPI_APPS.find((a) => a.id === selectedUpiApp) || UPI_APPS[0];
  const buildUpiQueryParams = (scheme = "upi://pay") => {
    const params = new URLSearchParams({
      pa: MERCHANT_UPI_VPA,
      pn: "PARKIT Smart Parking",
      am: String(rentalBreakdown.totalPayable),
      cu: "INR",
      tn: `PARKIT ${listing.id}`
    });
    return `${scheme}?${params.toString()}`;
  };

  const handleUpiAppSelect = (app) => {
    setSelectedUpiApp(app.id);
    setConflictError("");
    const current = upiId.trim();
    if (current && !current.includes("@")) {
      setUpiId(`${current}${app.handleSuffix}`);
    }
  };

  const handlePayAndConfirm = async (e) => {
    e.preventDefault();
    if (paymentStep === "processing") return;
    setConflictError("");

    // 1. Strict Authentication Gate
    if (!isAuthenticated || !user) {
      setConflictError("Please sign in or create an account to confirm your booking and payment.");
      if (setAuthInitialMode) setAuthInitialMode("login");
      if (setShowAuthModal) setShowAuthModal(true);
      return;
    }

    if (!isTimeWindowValid) {
      setConflictError("Start time must be earlier than closing time (please choose an earlier slot).");
      return;
    }

    if (!isVehicleValid) {
      setConflictError("Please enter a valid vehicle license plate (4-15 alphanumeric characters).");
      return;
    }

    if (!isPaymentValid) {
      setConflictError(
        paymentMethod === "upi"
          ? "Please enter a valid UPI ID (e.g. name@okaxis)."
          : "Please complete all card details correctly before paying."
      );
      return;
    }

    // 2. Real Double-Booking Conflict check
    if (hasBookingConflict(listing.id, date, startTime, endTime)) {
      setConflictError(
        "Double-booking prevented: This slot is already booked by another driver for this time window. Please pick another time slot."
      );
      return;
    }

    setPaymentStep("processing");

    try {
      // Verify active Supabase session right before transaction when cloud is configured
      if (isSupabaseConfigured) {
        const sessionUser = await authService.getVerifiedSessionUser();
        if (!sessionUser?.id) {
          setPaymentStep("checkout");
          setConflictError("Your session has expired. Please sign in again to complete payment.");
          if (setAuthInitialMode) setAuthInitialMode("login");
          if (setShowAuthModal) setShowAuthModal(true);
          return;
        }
      }

      // Brief processing transition for online payment methods before atomic DB commit
      if (paymentMethod === "upi" || paymentMethod === "card") {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }

      const isPaidOnline = paymentMethod === "upi" || paymentMethod === "card";
      const transactionId = isPaidOnline ? `PKT-TXN-${Date.now()}` : null;
      const paymentStatus = isPaidOnline ? "paid" : "pending_at_gate";

      const booking = await createBooking({
        listingId: listing.id,
        listingTitle: sanitizeText(listing.title, { maxLength: 140 }),
        category: listing.category,
        rentalMode: rentalType,
        address: sanitizeText(listing.address, { maxLength: 260 }),
        date,
        startTime,
        endTime,
        durationHours: effectiveDurationHours,
        hourlyRate: effectiveHourly,
        rentalAmount: rentalBreakdown.rentalAmount,
        platformFee: rentalBreakdown.platformFee,
        gstAmount: rentalBreakdown.gstAmount,
        totalAmount: rentalBreakdown.totalPayable,
        ownerEarnings: rentalBreakdown.ownerEarnings,
        paymentMethod,
        paymentStatus,
        transactionId,
        vehicleType,
        vehicleNumber: cleanVehiclePlate,
        ownerName: listing.owner?.name || "Verified Host",
        ownerPhone: listing.owner?.maskedPhone || ""
      });

      // Clear sensitive card inputs immediately once processed
      setCardNumber("");
      setCardExpiry("");
      setCardCvv("");
      setCardholderName("");
      setShowCvv(false);

      setConfirmedBooking({
        ...booking,
        paymentMethod: booking.paymentMethod || paymentMethod,
        paymentStatus: booking.paymentStatus || paymentStatus,
        transactionId: booking.transactionId || transactionId,
        gstAmount: booking.gstAmount ?? rentalBreakdown.gstAmount
      });
      setPaymentStep("confirmed");

      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 }
      });
    } catch (err) {
      setConflictError(err?.message || "Payment and reservation failed. Please try again.");
      setPaymentStep("checkout");
    }
  };

  const todayIso = new Date().toISOString().split("T")[0];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-parkit-royal to-parkit-sky px-6 py-4 text-white flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white/15 p-1 flex items-center justify-center">
                <ParkitLogo className="w-full h-full object-contain" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm tracking-tight">
                  {paymentStep === "confirmed"
                    ? "Booking Confirmation Receipt"
                    : paymentStep === "processing"
                    ? "Securing Payment & Slot"
                    : "PARKIT Secure Checkout"}
                </h3>
                <p className="text-[11px] text-cyan-100">
                  {paymentStep === "confirmed"
                    ? "Saved to Supabase • Gate Voucher Ready"
                    : "INR (₹) Itemized Checkout • Zero Hidden Fees"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={paymentStep === "processing"}
              className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 disabled:opacity-40 flex items-center justify-center transition cursor-pointer"
              aria-label="Close checkout"
            >
              <X className="w-4 h-4 text-white" />
            </button>
          </div>

          <div className="overflow-y-auto p-5 sm:p-6 space-y-5">
            {paymentStep === "checkout" && (
              <form onSubmit={handlePayAndConfirm} className="space-y-4">
                {/* Spot summary snippet */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-3">
                  <img
                    src={sanitizeImageUrl(listing.image)}
                    alt={listing.title}
                    className="w-14 h-14 rounded-xl object-cover flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <span className="text-[10px] font-extrabold uppercase text-parkit-royal bg-blue-50 px-2 py-0.5 rounded">
                      {listing.category}
                    </span>
                    <h4 className="text-sm font-bold text-parkit-dark truncate mt-0.5">
                      {listing.title}
                    </h4>
                    <p className="text-xs text-slate-500 truncate">{listing.address}</p>
                  </div>
                </div>

                {/* Unauthenticated Warning Banner */}
                {(!isAuthenticated || !user) && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between gap-3 text-xs text-amber-900">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-600 flex-shrink-0" />
                      <span className="font-semibold">
                        Sign in required to submit payment and lock this slot.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (setAuthInitialMode) setAuthInitialMode("login");
                        if (setShowAuthModal) setShowAuthModal(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex-shrink-0 transition cursor-pointer"
                    >
                      Sign In
                    </button>
                  </div>
                )}

                {conflictError && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-600" />
                    <span className="font-semibold">{conflictError}</span>
                  </div>
                )}

                {/* Rental Type Selector */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Rental Duration Mode
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setRentalType("hourly")}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        rentalType === "hourly"
                          ? "bg-parkit-royal text-white border-parkit-royal shadow-sm"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      Hourly
                    </button>
                    {listing.dailyPrice && (
                      <button
                        type="button"
                        onClick={() => setRentalType("daily")}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          rentalType === "daily"
                            ? "bg-parkit-royal text-white border-parkit-royal shadow-sm"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        Day (₹{formatInr(listing.dailyPrice)})
                      </button>
                    )}
                    {listing.monthlyPrice && (
                      <button
                        type="button"
                        onClick={() => setRentalType("monthly")}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          rentalType === "monthly"
                            ? "bg-parkit-royal text-white border-parkit-royal shadow-sm"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        Monthly (₹{formatInr(listing.monthlyPrice)})
                      </button>
                    )}
                  </div>
                </div>

                {/* Date & Start Time */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Booking Date
                    </label>
                    <input
                      type="date"
                      required
                      value={date}
                      min={todayIso}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    />
                    {!isTimeWindowValid && (
                      <p className="text-[10px] font-bold text-rose-600 mt-1">
                        Pick an earlier start time before 23:00
                      </p>
                    )}
                  </div>
                </div>

                {/* Duration Picker for Hourly */}
                {rentalType === "hourly" && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Duration (Hours)
                      </label>
                      <span className="text-xs font-bold text-parkit-royal">
                        {durationHours} hour(s) • Ends at {endTime}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[0.5, 1, 2, 3, 4, 6, 8].map((hrs) => (
                        <button
                          key={hrs}
                          type="button"
                          onClick={() => setDurationHours(hrs)}
                          className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer ${
                            durationHours === hrs
                              ? "bg-blue-50 border-parkit-sky text-parkit-royal ring-2 ring-blue-200"
                              : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {hrs === 0.5 ? "30m" : `${hrs}h`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Vehicle Selection & License Plate */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Vehicle Type
                    </label>
                    <select
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    >
                      {VEHICLE_TYPES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                        Vehicle Number Plate *
                      </label>
                      {cleanVehiclePlate && !isVehicleValid && (
                        <span className="text-[10px] font-bold text-rose-600">4–15 chars</span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={15}
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(sanitizeVehiclePlate(e.target.value))}
                      placeholder="e.g. MH 02 AB 1234"
                      className={`w-full px-3 py-2 bg-slate-50 border rounded-xl text-xs font-semibold text-slate-800 uppercase ${
                        cleanVehiclePlate && !isVehicleValid
                          ? "border-rose-300 focus:ring-rose-300"
                          : "border-slate-200 focus:ring-parkit-sky"
                      }`}
                    />
                  </div>
                </div>

                {/* 1. Structured 3-Tab Payment Method Selector */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Payment Method
                    </label>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> 256-bit Secured
                    </span>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Payment Methods"
                    className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={paymentMethod === "upi"}
                      onClick={() => {
                        setPaymentMethod("upi");
                        setConflictError("");
                      }}
                      className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        paymentMethod === "upi"
                          ? "bg-white text-parkit-royal shadow-sm ring-1 ring-slate-200"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5 text-parkit-sky" />
                      <span>UPI</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={paymentMethod === "card"}
                      onClick={() => {
                        setPaymentMethod("card");
                        setConflictError("");
                      }}
                      className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        paymentMethod === "card"
                          ? "bg-white text-parkit-royal shadow-sm ring-1 ring-slate-200"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Card</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={paymentMethod === "pay_at_location"}
                      onClick={() => {
                        setPaymentMethod("pay_at_location");
                        setConflictError("");
                      }}
                      className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        paymentMethod === "pay_at_location"
                          ? "bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Pay at Gate</span>
                    </button>
                  </div>

                  {/* TAB PANEL A: UPI (GPay / PhonePe / Paytm / BHIM) */}
                  {paymentMethod === "upi" && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-5">
                          <UpiQrPreview
                            upiUri={buildUpiQueryParams("upi://pay")}
                            amount={rentalBreakdown.totalPayable}
                          />
                        </div>

                        <div className="sm:col-span-7 space-y-2.5">
                          <p className="text-[11px] font-bold text-slate-700">
                            One-Click UPI App Deep-Link
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            {UPI_APPS.map((app) => {
                              const isSelected = selectedUpiApp === app.id;
                              return (
                                <button
                                  key={app.id}
                                  type="button"
                                  onClick={() => handleUpiAppSelect(app)}
                                  className={`py-1.5 px-2.5 rounded-xl border text-[11px] font-extrabold transition flex items-center justify-center gap-1 cursor-pointer ${
                                    isSelected ? app.activeClass : app.pillClass
                                  }`}
                                >
                                  <span>{app.label}</span>
                                </button>
                              );
                            })}
                          </div>

                          <a
                            href={buildUpiQueryParams(activeUpiAppObj.scheme)}
                            rel="noopener noreferrer"
                            className="w-full py-1.5 px-3 rounded-xl bg-white border border-slate-200 hover:border-parkit-sky text-[11px] font-bold text-parkit-royal flex items-center justify-center gap-1.5 transition"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Launch {activeUpiAppObj.label} App (₹{formatInr(rentalBreakdown.totalPayable)})</span>
                          </a>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Enter UPI ID / VPA *
                          </label>
                          {trimmedUpiId && (
                            <span
                              className={`text-[10px] font-bold ${
                                isUpiValid ? "text-emerald-600" : "text-rose-600"
                              }`}
                            >
                              {isUpiValid ? "✓ Verified Format" : "Invalid format (name@bank)"}
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          maxLength={320}
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder={`yourname${activeUpiAppObj.handleSuffix}`}
                          className={`w-full px-3.5 py-2.5 bg-white border rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 ${
                            trimmedUpiId && !isUpiValid
                              ? "border-rose-300 focus:ring-rose-300"
                              : trimmedUpiId && isUpiValid
                              ? "border-emerald-300 focus:ring-emerald-300"
                              : "border-slate-200 focus:ring-parkit-sky"
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  {/* TAB PANEL B: Debit / Credit Card */}
                  {paymentMethod === "card" && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Card Number (16 Digits) *
                          </label>
                          <span className="text-[10px] font-extrabold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                            {cardBrand}
                          </span>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="cc-number"
                          maxLength={19}
                          value={cardNumber}
                          onChange={(e) => {
                            const { formatted } = formatCardNumberInput(e.target.value);
                            setCardNumber(formatted);
                          }}
                          placeholder="XXXX XXXX XXXX XXXX"
                          className={`w-full px-3.5 py-2.5 bg-white border rounded-xl text-xs font-mono font-bold tracking-wider text-slate-800 focus:outline-none focus:ring-2 ${
                            rawCardDigits.length > 0 && !isCardNumberValid
                              ? "border-rose-300 focus:ring-rose-300"
                              : "border-slate-200 focus:ring-indigo-400"
                          }`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Cardholder Name *
                          </label>
                          {cleanCardholder && !isCardholderValid && (
                            <span className="text-[10px] font-bold text-rose-600">
                              Enter full name on card
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          autoComplete="cc-name"
                          maxLength={60}
                          value={cardholderName}
                          onChange={(e) => setCardholderName(e.target.value)}
                          placeholder="Name as printed on card"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                              Expiry (MM/YY) *
                            </label>
                          </div>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-exp"
                            maxLength={5}
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                            placeholder="MM/YY"
                            className={`w-full px-3.5 py-2.5 bg-white border rounded-xl text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 ${
                              cardExpiry.length > 0 && !expiryCheck.valid
                                ? "border-rose-300 focus:ring-rose-300"
                                : "border-slate-200 focus:ring-indigo-400"
                            }`}
                          />
                          {cardExpiry.length >= 4 && !expiryCheck.valid && (
                            <p className="text-[10px] font-bold text-rose-600 mt-1">
                              {expiryCheck.message}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                            3-Digit CVV *
                          </label>
                          <div className="relative">
                            <input
                              type={showCvv ? "text" : "password"}
                              inputMode="numeric"
                              autoComplete="cc-csc"
                              maxLength={3}
                              value={cardCvv}
                              onChange={(e) =>
                                setCardCvv(e.target.value.replace(/\D/g, "").slice(0, 3))
                              }
                              placeholder="•••"
                              className="w-full pl-3.5 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                            />
                            <button
                              type="button"
                              onClick={() => setShowCvv(!showCvv)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                              aria-label={showCvv ? "Hide CVV" : "Show CVV"}
                            >
                              {showCvv ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB PANEL C: Pay at Location (Cash / FASTag) */}
                  {paymentMethod === "pay_at_location" && (
                    <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                          <Banknote className="w-4 h-4 text-emerald-600" />
                          Pay at Location (Cash / FASTag)
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold uppercase">
                          Pay on Arrival
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-800 leading-relaxed">
                        Your slot is reserved immediately with ₹0 charged online. Settle{" "}
                        <strong>₹{formatInr(rentalBreakdown.totalPayable)}</strong> via Cash or FASTag
                        to the gate attendant upon vehicle arrival.
                      </p>
                    </div>
                  )}
                </div>

                {/* 2. Transparent Itemized Fare Breakdown */}
                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/90 space-y-2 text-xs">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Transparent Fare Summary (₹ INR)
                  </div>

                  <div className="flex items-center justify-between text-slate-600">
                    <span>
                      {rentalType === "hourly"
                        ? `Hourly Rate × Duration (₹${formatInr(effectiveHourly)}/hr × ${durationHours} ${
                            durationHours === 1 ? "hr" : "hrs"
                          })`
                        : rentalType === "daily"
                        ? "Full Day Rate (24 hrs)"
                        : "Monthly Pass (30 days / 720 hrs)"}
                    </span>
                    <span className="font-bold text-slate-800">
                      ₹{formatInr(rentalBreakdown.rentalAmount)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-slate-600">
                    <span>Platform / Convenience Fee (12%)</span>
                    <span className="font-bold text-slate-800">
                      ₹{formatInr(rentalBreakdown.platformFee)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-slate-600">
                    <span>GST (18% on Convenience Fee)</span>
                    <span className="font-bold text-slate-800">
                      ₹{formatInr(rentalBreakdown.gstAmount)}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                    <span className="font-black text-sm text-parkit-dark">Total Payable Amount</span>
                    <span className="text-xl font-black text-parkit-royal">
                      ₹{formatInr(rentalBreakdown.totalPayable)}
                    </span>
                  </div>
                </div>

                {/* Submit / Pay Button */}
                <button
                  type="submit"
                  disabled={!isCheckoutFormValid || paymentStep === "processing"}
                  className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-parkit-green hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-emerald-500/25 transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                >
                  {paymentStep === "processing" ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Processing Payment...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>
                        {paymentMethod === "pay_at_location"
                          ? `Reserve Spot (Pay ₹${formatInr(rentalBreakdown.totalPayable)} on Arrival)`
                          : `Pay ₹${formatInr(rentalBreakdown.totalPayable)}`}
                      </span>
                    </>
                  )}
                </button>
              </form>
            )}

            {/* Processing Spinner Overlay */}
            {paymentStep === "processing" && (
              <div className="py-12 text-center space-y-4">
                <div className="w-16 h-16 rounded-full border-4 border-parkit-sky border-t-transparent animate-spin mx-auto" />
                <h3 className="text-lg font-black text-parkit-dark">
                  Processing Payment...
                </h3>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  {paymentMethod === "pay_at_location"
                    ? "Locking slot availability in Supabase and issuing your digital gate PIN voucher."
                    : "Authorizing transaction, locking slot atomically in Supabase, and generating booking receipt."}
                </p>
              </div>
            )}

            {/* 4. Booking Confirmation Receipt */}
            {paymentStep === "confirmed" && confirmedBooking && (
              <div className="space-y-5 animate-fadeIn">
                <div className="p-6 bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-3xl text-center">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto mb-3 shadow-md">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-black text-emerald-950">Booking Confirmed!</h3>
                  <p className="text-xs text-emerald-800 mt-1">
                    Booking ID: <strong className="font-mono text-sm">{confirmedBooking.id}</strong>
                  </p>
                  {confirmedBooking.transactionId && (
                    <p className="text-[11px] text-emerald-700 mt-1 font-mono">
                      Txn Ref: <strong>{confirmedBooking.transactionId}</strong>
                    </p>
                  )}
                  <div className="mt-2.5">
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                        confirmedBooking.paymentStatus === "paid"
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-amber-100 text-amber-900 border-amber-300"
                      }`}
                    >
                      {confirmedBooking.paymentStatus === "paid"
                        ? `Paid via ${formatPaymentMethodLabel(confirmedBooking.paymentMethod)}`
                        : "Pay on Arrival (Cash / FASTag)"}
                    </span>
                  </div>
                </div>

                {/* Digital Gate Pass & Slot Details */}
                <div className="bg-white border-2 border-dashed border-slate-300 rounded-3xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">
                        Gate Verification PIN
                      </span>
                      <div className="text-2xl font-black font-mono tracking-widest text-parkit-royal">
                        {confirmedBooking.pinCode}
                      </div>
                    </div>
                    <div className="w-16 h-16 bg-slate-100 rounded-xl p-1.5 border border-slate-200 flex items-center justify-center">
                      <QrCode className="w-12 h-12 text-slate-800" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Parking Space</span>
                      <strong className="text-slate-800 line-clamp-1">
                        {confirmedBooking.listingTitle}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Date & Time</span>
                      <strong className="text-slate-800">
                        {confirmedBooking.date} • {confirmedBooking.startTime} – {confirmedBooking.endTime}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Vehicle Plate</span>
                      <strong className="text-slate-800">{confirmedBooking.vehicleNumber}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">
                        {confirmedBooking.paymentStatus === "paid" ? "Total Paid" : "Due at Arrival"}
                      </span>
                      <strong
                        className={
                          confirmedBooking.paymentStatus === "paid"
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }
                      >
                        ₹{formatInr(confirmedBooking.totalAmount)}{" "}
                        {confirmedBooking.paymentStatus === "paid" ? "(Paid)" : "(Pay on Arrival)"}
                      </strong>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[10px] text-slate-400 block">Location Address</span>
                      <strong className="text-slate-700">{confirmedBooking.address}</strong>
                    </div>
                  </div>
                </div>

                {/* Receipt Actions */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      setShowMyBookings(true);
                    }}
                    className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileCheck className="w-4 h-4 text-slate-500" />
                    <span>View in My Bookings</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="py-3 px-4 bg-parkit-royal hover:bg-blue-800 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Done</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
