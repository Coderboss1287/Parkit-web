import React, { useEffect, useState } from "react";
import {
  Building2,
  PlusCircle,
  Calendar,
  IndianRupee,
  Clock,
  CheckCircle,
  Trash2,
  MessageSquare,
  BarChart3,
  AlertCircle,
  TrendingUp,
  Lock,
  ShieldCheck
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { isSupabaseConfigured } from "../lib/supabase";
import { sanitizeImageUrl } from "../utils/security";
import { formatInr } from "../utils/pricingEngine";
import AddListingModal from "./AddListingModal";
import ChatModal from "./ChatModal";

export default function GiveToRentDashboard() {
  const {
    user,
    isAuthenticated,
    listings,
    bookings,
    refreshBookings,
    verifyBookingGatePin,
    verifyHostGatePinByCode,
    deleteListing,
    updateListing,
    messages,
    showAddListing,
    setShowAddListing,
    setShowAuthModal,
    setAuthInitialMode,
    setAuthRedirectMode
  } = useApp();

  const [activeTab, setActiveTab] = useState("overview"); // 'overview' | 'spaces' | 'availability' | 'bookings' | 'earnings' | 'messages'
  const [selectedChatListing, setSelectedChatListing] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingListingId, setDeletingListingId] = useState(null);
  const [deleteErrorById, setDeleteErrorById] = useState({});
  const [pinInputs, setPinInputs] = useState({});
  const [pinErrors, setPinErrors] = useState({});
  const [verifyingBookingId, setVerifyingBookingId] = useState(null);
  const [quickPinInput, setQuickPinInput] = useState("");
  const [quickPinError, setQuickPinError] = useState("");
  const [quickVerifiedBooking, setQuickVerifiedBooking] = useState(null);
  const [isVerifyingQuickPin, setIsVerifyingQuickPin] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user?.id && refreshBookings) {
      refreshBookings();
    }
  }, [isAuthenticated, user?.id, refreshBookings]);

  const isSuperAdmin = Boolean(isSupabaseConfigured && isAuthenticated && user?.role === "admin");
  const myListings = isSuperAdmin
    ? listings
    : isAuthenticated && user?.id
      ? listings.filter(
        (l) =>
          l.ownerId === user.id ||
          l.hostId === user.id ||
          l.userId === user.id ||
          l.host_id === user.id ||
          l.user_id === user.id ||
          l.owner?.id === user.id
      )
      : [];

  const myListingIds = new Set(myListings.map((l) => String(l.id)));
  const myBookings = isSuperAdmin
    ? bookings
    : bookings.filter((b) => {
      const targetSpotId = String(b.spotId ?? b.listingId ?? "");
      return (
        myListingIds.has(targetSpotId) ||
        (user?.id && (b.hostId === user.id || b.ownerId === user.id))
      );
    });

  // Availability blocker states
  const [blockedDate, setBlockedDate] = useState("");
  const [blockedTimeStart, setBlockedTimeStart] = useState("14:00");
  const [blockedTimeEnd, setBlockedTimeEnd] = useState("16:00");
  const [blockedListingId, setBlockedListingId] = useState(myListings[0]?.id || "");
  const [availabilityMessage, setAvailabilityMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const handleVerifyGatePin = async (bookingId) => {
    const rawPin = (pinInputs[bookingId] || "").trim();
    if (!/^\d{4}$/.test(rawPin)) {
      setPinErrors((prev) => ({ ...prev, [bookingId]: "Invalid Gate PIN" }));
      return;
    }

    setVerifyingBookingId(bookingId);
    setPinErrors((prev) => ({ ...prev, [bookingId]: "" }));

    try {
      await verifyBookingGatePin(bookingId, rawPin);
      setPinInputs((prev) => ({ ...prev, [bookingId]: "" }));
    } catch (err) {
      setPinErrors((prev) => ({
        ...prev,
        [bookingId]: err?.message || "Invalid Gate PIN"
      }));
    } finally {
      setVerifyingBookingId(null);
    }
  };

  const handleQuickPinVerify = async (e) => {
    e.preventDefault();
    const rawPin = quickPinInput.trim();
    setQuickPinError("");
    setQuickVerifiedBooking(null);

    if (!/^\d{4}$/.test(rawPin)) {
      setQuickPinError("No active booking matches that PIN");
      return;
    }

    setIsVerifyingQuickPin(true);
    try {
      const matched = await verifyHostGatePinByCode(rawPin);
      setQuickVerifiedBooking(matched);
      setQuickPinInput("");
    } catch (err) {
      setQuickPinError(err?.message || "No active booking matches that PIN");
    } finally {
      setIsVerifyingQuickPin(false);
    }
  };

  const renderQuickGateCheckInCard = () => (
    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1D4ED8]" strokeWidth={1.75} />
            <h3 className="text-base font-semibold text-[#0F172A]">Gate PIN Verification</h3>
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            Enter a driver&apos;s 4-digit Gate PIN to verify arrival, collect gate payment if due, and mark Checked In.
          </p>
        </div>

        <form onSubmit={handleQuickPinVerify} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            autoComplete="off"
            placeholder="Enter 4-digit PIN"
            value={quickPinInput}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
              setQuickPinInput(digits);
              if (quickPinError) setQuickPinError("");
            }}
            aria-label="Enter 4-digit PIN"
            className={`w-40 px-3 py-2 bg-white border rounded-lg text-xs font-mono text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 ${quickPinError
                ? "border-rose-300 focus:ring-rose-200"
                : "border-[#E2E8F0] focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              }`}
          />
          <button
            type="submit"
            disabled={isVerifyingQuickPin}
            className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap"
          >
            {isVerifyingQuickPin ? "Verifying..." : "Verify & Check In"}
          </button>
        </form>
      </div>

      {quickPinError && (
        <div
          className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" strokeWidth={1.75} />
          <span>{quickPinError}</span>
        </div>
      )}

      {quickVerifiedBooking && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                <CheckCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                Verified • Checked In
              </span>
              <span className="font-mono text-[11px] text-emerald-700">
                ({quickVerifiedBooking.id})
              </span>
            </div>
            <p className="text-[#0F172A] font-medium">
              {quickVerifiedBooking.listingTitle} · {quickVerifiedBooking.date} ·{" "}
              {quickVerifiedBooking.startTime} – {quickVerifiedBooking.endTime}
              {(quickVerifiedBooking.licensePlate || quickVerifiedBooking.vehicleNumber)
                ? ` · ${quickVerifiedBooking.licensePlate || quickVerifiedBooking.vehicleNumber}`
                : ""}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <span className="font-semibold text-emerald-800 tabular-nums">
              ₹{formatInr(quickVerifiedBooking.totalAmount)} · Paid
            </span>
          </div>
        </div>
      )}
    </div>
  );

  const renderGateCheckInControl = (b) => {
    const normStatus = String(b.status || "").trim().toLowerCase();

    if (normStatus === "checked_in") {
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
            <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Verified • Driver Checked In</span>
          </span>
        </div>
      );
    }

    if (normStatus === "cancelled") {
      return (
        <span className="text-xs text-slate-400 capitalize">
          Cancelled
        </span>
      );
    }

    const currentPin = pinInputs[b.id] || "";
    const currentError = pinErrors[b.id] || "";
    const isVerifying = verifyingBookingId === b.id;
    const needsGateCollection =
      b.paymentMethod === "pay_at_location" && b.paymentStatus !== "paid";

    return (
      <div className="space-y-1.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleVerifyGatePin(b.id);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            autoComplete="off"
            placeholder="4-digit PIN"
            value={currentPin}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
              setPinInputs((prev) => ({ ...prev, [b.id]: digits }));
              if (currentError) {
                setPinErrors((prev) => ({ ...prev, [b.id]: "" }));
              }
            }}
            aria-label={`Enter 4-digit Gate PIN for booking ${b.id}`}
            className={`w-28 px-2.5 py-1.5 bg-white border rounded-md text-xs font-mono text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 ${currentError
                ? "border-rose-300 focus:ring-rose-200"
                : "border-[#E2E8F0] focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              }`}
          />

          <button
            type="submit"
            disabled={isVerifying}
            className="px-3 py-1.5 rounded-md bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap"
          >
            {isVerifying ? "Verifying..." : "Verify & Check In"}
          </button>

          {needsGateCollection && (
            <span className="px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium tabular-nums whitespace-nowrap">
              Collect ₹{formatInr(b.totalAmount)} at gate
            </span>
          )}
        </form>

        {currentError && (
          <p className="text-[11px] font-medium text-rose-700" role="alert">
            {currentError}
          </p>
        )}
      </div>
    );
  };

  if (!isAuthenticated || !user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-xl p-8 border border-slate-200 text-center space-y-4">
          <div className="w-11 h-11 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">Sign In Required</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Sign in with your account to view or manage parking spaces, availability, and host earnings.
          </p>
          <button
            onClick={() => {
              setAuthInitialMode("login");
              setAuthRedirectMode("give_to_rent");
              setShowAuthModal(true);
            }}
            className="w-full py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium transition-colors duration-150 cursor-pointer"
          >
            Sign In to Host Dashboard
          </button>
        </div>
      </div>
    );
  }

  // Host earnings metrics in INR calculated strictly from authenticated host's real bookings
  const totalHostEarnings = myBookings
    .filter((b) => b.status !== "cancelled")
    .reduce((acc, b) => acc + (b.ownerEarnings || Math.round(b.totalAmount * 0.88)), 0);

  const totalBookingsCount = myBookings.filter((b) => b.status !== "cancelled").length;
  const activeSpacesCount = myListings.filter((l) => l.isAvailable).length;

  const handleToggleListing = async (id, currentStatus) => {
    setActionError("");
    try {
      await updateListing(id, { isAvailable: !currentStatus });
    } catch (err) {
      setActionError(err?.message || "Unable to update listing availability.");
    }
  };

  const handleDeleteListing = async (id) => {
    setActionError("");
    setDeleteErrorById((prev) => ({ ...prev, [id]: "" }));
    setDeletingListingId(id);
    try {
      await deleteListing(id);
      setConfirmDeleteId((prev) => (prev === id ? null : prev));
    } catch (err) {
      const msg = err?.message || "Unable to delete this listing.";
      setActionError(msg);
      setDeleteErrorById((prev) => ({ ...prev, [id]: msg }));
    } finally {
      setDeletingListingId(null);
    }
  };

  const handleBlockSlot = async (e) => {
    e.preventDefault();
    setActionError("");
    if (!blockedDate || !blockedListingId) return;

    const target = myListings.find((l) => l.id === blockedListingId);
    if (!target) {
      setActionError("Unauthorized or unknown listing selected.");
      return;
    }

    const currentBlocked = target.schedule?.blockedDates || [];
    const currentSlots = target.schedule?.blockedSlots || [];

    const slotStr = `${blockedTimeStart}-${blockedTimeEnd}`;
    try {
      await updateListing(blockedListingId, {
        schedule: {
          ...target.schedule,
          blockedDates: [...new Set([...currentBlocked, blockedDate])],
          blockedSlots: [...new Set([...currentSlots, slotStr])]
        }
      });

      setAvailabilityMessage(`Successfully blocked ${blockedDate} (${slotStr}) for ${target.title}!`);
      setTimeout(() => setAvailabilityMessage(""), 4000);
      setBlockedDate("");
    } catch (err) {
      setActionError(err?.message || "Unable to block slot for this listing.");
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {actionError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" strokeWidth={1.75} />
            <span>{actionError}</span>
          </div>
        </div>
      )}
      {/* Top Header */}
      <section className="bg-white border-b border-slate-200 py-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Host Dashboard
            </h1>
            <p className="text-sm text-slate-600 mt-0.5 max-w-xl">
              List idle residential or commercial bays and track bookings across India.
            </p>
          </div>

          <button
            onClick={() => setShowAddListing(true)}
            className="self-start md:self-auto px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-medium text-sm flex items-center gap-2 transition-colors duration-150 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" strokeWidth={1.75} />
            <span>List New Space</span>
          </button>
        </div>
      </section>

      {/* Workspace Navigation Bar */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-1 overflow-x-auto py-2">
            {[
              { id: "overview", label: "Overview", icon: BarChart3 },
              { id: "spaces", label: `My Spaces (${myListings.length})`, icon: Building2 },
              { id: "availability", label: "Availability", icon: Calendar },
              { id: "bookings", label: `Reservations (${myBookings.length})`, icon: Clock },
              { id: "earnings", label: "Earnings", icon: IndianRupee },
              { id: "messages", label: "Messages", icon: MessageSquare }
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors duration-150 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${activeTab === tab.id
                      ? "bg-emerald-700 text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                    }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={1.75} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Tab Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <span className="text-xs font-medium text-slate-500 block mb-1">
                  Net Host Earnings
                </span>
                <div className="text-2xl font-semibold text-emerald-700 tabular-nums">
                  ₹{totalHostEarnings}
                </div>
                <div className="flex items-center gap-1 mt-1.5 text-xs text-slate-500">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                  <span>Direct payout balance</span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <span className="text-xs font-medium text-slate-500 block mb-1">
                  Confirmed Bookings
                </span>
                <div className="text-2xl font-semibold text-slate-900 tabular-nums">
                  {totalBookingsCount}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">Active &amp; completed reservations</p>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <span className="text-xs font-medium text-slate-500 block mb-1">
                  Active Listings
                </span>
                <div className="text-2xl font-semibold text-slate-900 tabular-nums">
                  {activeSpacesCount} / {myListings.length}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">Visible to drivers</p>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <span className="text-xs font-medium text-slate-500 block mb-1">
                  Platform Fee
                </span>
                <div className="text-2xl font-semibold text-slate-900 tabular-nums">12%</div>
                <p className="text-xs text-slate-500 mt-1.5">88% goes directly to host</p>
              </div>
            </div>

            {/* Top Quick Gate Check-In Card */}
            {renderQuickGateCheckInCard()}

            {/* Recent Bookings & Host Guide */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-white p-6 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                  <h3 className="text-base font-semibold text-slate-900">
                    Recent Bookings
                  </h3>
                  <button
                    onClick={() => setActiveTab("bookings")}
                    className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
                  >
                    View all ({myBookings.length})
                  </button>
                </div>

                {myBookings.length === 0 ? (
                  <div className="py-8 text-center text-slate-500">
                    <Clock className="w-7 h-7 mx-auto mb-2 text-slate-300" strokeWidth={1.75} />
                    <p className="text-sm font-medium text-slate-900">No reservations yet</p>
                    <p className="text-xs text-slate-500 mt-1">Driver bookings for your spaces will appear here.</p>
                  </div>
                ) : (
                  <div className="space-y-3 pt-4">
                    {myBookings.slice(0, 4).map((b) => (
                      <div
                        key={b.id}
                        className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <strong className="text-[#0F172A] font-medium">{b.listingTitle}</strong>
                              <span className="font-mono text-[11px] text-slate-400">({b.id})</span>
                            </div>
                            <p className="text-slate-500 mt-0.5 tabular-nums">
                              {b.date} · {b.startTime} – {b.endTime} · {b.licensePlate || b.vehicleNumber}
                            </p>
                          </div>

                          <div className="text-right">
                            <span className="font-semibold text-emerald-700 text-sm tabular-nums">
                              +₹{b.ownerEarnings || Math.round(b.totalAmount * 0.88)}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {b.paymentStatus === "paid" ? "Paid" : "Pending at Gate"}
                            </p>
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-[#E2E8F0]">
                          {renderGateCheckInControl(b)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Host Checklist */}
              <div className="lg:col-span-4 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Hosting Guidelines
                </h3>
                <ul className="space-y-3 text-xs text-slate-600 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>Share gate entry instructions and keep your 4-digit access PIN up to date.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>Block dates in advance when the bay is needed for personal use.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>Respond quickly to renter messages to increase repeat bookings.</span>
                  </li>
                </ul>

                <button
                  onClick={() => setShowAddListing(true)}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-lg transition-colors duration-150 cursor-pointer"
                >
                  + Add Parking Space
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MY SPACES */}
        {activeTab === "spaces" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Your Parking Spaces ({myListings.length})
              </h2>
              <button
                onClick={() => setShowAddListing(true)}
                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-lg transition-colors duration-150 flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" strokeWidth={1.75} />
                <span>Add Space</span>
              </button>
            </div>

            {myListings.length === 0 ? (
              <div className="p-12 text-center bg-white rounded-xl border border-slate-200">
                <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-3" strokeWidth={1.5} />
                <h3 className="text-base font-semibold text-slate-900">No parking spaces listed yet</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  List a driveway, society slot, or commercial bay to accept driver reservations.
                </p>
                <button
                  onClick={() => setShowAddListing(true)}
                  className="mt-5 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-lg transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" strokeWidth={1.75} />
                  <span>List Your First Space</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {myListings.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white rounded-xl p-5 border border-slate-200 flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative w-full h-36 rounded-lg overflow-hidden mb-3 bg-slate-100 border border-slate-200">
                        <img src={sanitizeImageUrl(item.image)} alt="" className="w-full h-full object-cover" />
                        <div className="absolute top-2.5 left-2.5">
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-800 border border-slate-200">
                            {item.category}
                          </span>
                        </div>
                        <div className="absolute top-2.5 right-2.5">
                          <button
                            onClick={() => handleToggleListing(item.id, item.isAvailable)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors duration-150 cursor-pointer ${item.isAvailable
                                ? "bg-emerald-700 text-white"
                                : "bg-slate-800 text-slate-200"
                              }`}
                          >
                            {item.isAvailable ? "Active" : "Paused"}
                          </button>
                        </div>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900 line-clamp-1">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{item.address}</p>

                      <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-center text-xs">
                        <div>
                          <span className="text-[11px] text-slate-500 block">Hourly</span>
                          <strong className="text-slate-900 font-semibold tabular-nums">₹{item.hourlyPrice}</strong>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Daily</span>
                          <strong className="text-slate-900 font-semibold tabular-nums">₹{item.dailyPrice || "–"}</strong>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Monthly</span>
                          <strong className="text-slate-900 font-semibold tabular-nums">₹{item.monthlyPrice || "–"}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200 mt-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500 tabular-nums">
                          Hours: {item.schedule?.openTime} – {item.schedule?.closeTime}
                        </span>

                        {confirmDeleteId === item.id ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-medium text-rose-700 mr-0.5">
                              Delete?
                            </span>
                            <button
                              type="button"
                              disabled={deletingListingId === item.id}
                              onClick={() => handleDeleteListing(item.id)}
                              className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-medium transition-colors duration-150 cursor-pointer"
                            >
                              {deletingListingId === item.id ? "Deleting..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              disabled={deletingListingId === item.id}
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setDeleteErrorById((prev) => ({ ...prev, [item.id]: "" }));
                              }}
                              className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-[11px] font-medium transition-colors duration-150 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError("");
                              setDeleteErrorById((prev) => ({ ...prev, [item.id]: "" }));
                              setConfirmDeleteId(item.id);
                            }}
                            className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors duration-150 cursor-pointer"
                            title="Delete Space"
                            aria-label={`Delete ${item.title}`}
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>

                      {deleteErrorById[item.id] && (
                        <p className="text-[11px] font-medium text-rose-700" role="alert">
                          {deleteErrorById[item.id]}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AVAILABILITY MANAGER */}
        {activeTab === "availability" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white p-6 rounded-xl border border-slate-200 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Block Dates &amp; Time Windows
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Temporarily mark a bay unavailable for maintenance or personal use.
                </p>
              </div>

              {availabilityMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800 flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                  <span>{availabilityMessage}</span>
                </div>
              )}

              <form onSubmit={handleBlockSlot} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Select Space
                  </label>
                  <select
                    value={blockedListingId}
                    onChange={(e) => setBlockedListingId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  >
                    {myListings.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={blockedDate}
                    min={new Date().toISOString().split("T")[0]}
                    onChange={(e) => setBlockedDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      value={blockedTimeStart}
                      onChange={(e) => setBlockedTimeStart(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      End Time
                    </label>
                    <input
                      type="time"
                      value={blockedTimeEnd}
                      onChange={(e) => setBlockedTimeEnd(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs rounded-lg transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-4 h-4" strokeWidth={1.75} />
                  <span>Block Time Window</span>
                </button>
              </form>
            </div>

            {/* Currently Blocked Windows */}
            <div className="lg:col-span-6 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                Blocked Dates &amp; Slots
              </h3>
              <div className="divide-y divide-slate-200">
                {myListings.map((l) => {
                  const blocked = l.schedule?.blockedDates || [];
                  const slots = l.schedule?.blockedSlots || [];
                  if (blocked.length === 0 && slots.length === 0) return null;

                  return (
                    <div key={l.id} className="py-3 text-xs">
                      <strong className="text-slate-900 font-medium block mb-1.5">{l.title}</strong>
                      <div className="flex flex-wrap gap-1.5">
                        {blocked.map((d, i) => (
                          <span key={i} className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-medium border border-rose-200 tabular-nums">
                            {d}
                          </span>
                        ))}
                        {slots.map((s, i) => (
                          <span key={i} className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-medium border border-amber-200 tabular-nums">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: INCOMING RESERVATIONS */}
        {activeTab === "bookings" && (
          <div className="space-y-4">
            {renderQuickGateCheckInCard()}
            <div className="bg-white rounded-xl p-6 border border-[#E2E8F0] space-y-4">
              <h2 className="text-lg font-semibold text-[#0F172A]">
                Incoming Reservations ({myBookings.length})
              </h2>

              {myBookings.length === 0 ? (
                <div className="py-10 text-center">
                  <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" strokeWidth={1.75} />
                  <p className="text-sm font-medium text-[#0F172A]">No reservations yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Confirmed bookings, vehicle plates, and gate PIN check-in controls will appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-slate-500 text-xs">
                        <th className="pb-3 font-medium pr-3">Booking ID</th>
                        <th className="pb-3 font-medium pr-3">Space</th>
                        <th className="pb-3 font-medium pr-3">Date &amp; Time</th>
                        <th className="pb-3 font-medium pr-3">Vehicle</th>
                        <th className="pb-3 font-medium pr-3">Payout</th>
                        <th className="pb-3 font-medium pr-3">Status</th>
                        <th className="pb-3 font-medium">Gate Check-In</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {myBookings.map((b) => (
                        <tr key={b.id} className="hover:bg-[#F8FAFC] transition-colors duration-150 align-top">
                          <td className="py-3.5 pr-3 font-mono font-medium text-[#1D4ED8]">{b.id}</td>
                          <td className="py-3.5 pr-3 font-medium text-[#0F172A]">{b.listingTitle}</td>
                          <td className="py-3.5 pr-3 text-slate-600 tabular-nums whitespace-nowrap">
                            {b.date} · {b.startTime} – {b.endTime}
                          </td>
                          <td className="py-3.5 pr-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                            {b.licensePlate || b.vehicleNumber}
                          </td>
                          <td className="py-3.5 pr-3 font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                            ₹{b.ownerEarnings || Math.round(b.totalAmount * 0.88)}
                            {b.paymentStatus === "paid" && (
                              <span className="block text-[10px] font-medium text-emerald-700">Paid</span>
                            )}
                          </td>
                          <td className="py-3.5 pr-3 whitespace-nowrap">
                            {(() => {
                              const normStatus = String(b.status || "").trim().toLowerCase();
                              return (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-xs font-medium ${normStatus === "checked_in"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : normStatus === "cancelled"
                                        ? "bg-rose-50 text-rose-700 border border-rose-200"
                                        : normStatus === "completed"
                                          ? "bg-slate-100 text-slate-600 border border-[#E2E8F0]"
                                          : "bg-blue-50 text-[#1D4ED8] border border-blue-200"
                                    }`}
                                >
                                  {normStatus === "checked_in"
                                    ? "Checked In"
                                    : normStatus === "cancelled"
                                      ? "Cancelled"
                                      : normStatus === "completed"
                                        ? "Completed"
                                        : "Confirmed"}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="py-3.5 min-w-[260px]">
                            {renderGateCheckInControl(b)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: REVENUE & EARNINGS */}
        {activeTab === "earnings" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500 font-medium">Net Host Earnings</span>
                <div className="text-2xl font-semibold text-emerald-700 mt-1 tabular-nums">₹{totalHostEarnings}</div>
                <p className="text-xs text-slate-500 mt-1">Credited after booking completion</p>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500 font-medium">Platform Commission</span>
                <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                  ₹{Math.round(totalHostEarnings * (12 / 88))}
                </div>
                <p className="text-xs text-slate-500 mt-1">12% fee for payments &amp; support</p>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500 font-medium">Total Bookings</span>
                <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{totalBookingsCount}</div>
                <p className="text-xs text-slate-500 mt-1">Verified check-ins</p>
              </div>
            </div>

            {myBookings.length === 0 ? (
              <div className="bg-white rounded-xl p-12 border border-slate-200 text-center">
                <BarChart3 className="w-10 h-10 text-slate-300 mx-auto mb-3" strokeWidth={1.5} />
                <h3 className="text-base font-semibold text-slate-900">No earnings recorded yet</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Completed driver bookings and payouts will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
                <div className="pb-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Payout Ledger</h3>
                    <p className="text-xs text-slate-500">Itemized host earnings in INR</p>
                  </div>
                </div>

                <div className="divide-y divide-slate-200">
                  {myBookings.map((b) => (
                    <div key={b.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-slate-900 font-medium block">{b.listingTitle}</strong>
                        <span className="text-slate-500 tabular-nums">{b.date} · {b.startTime} – {b.endTime} · {b.vehicleNumber}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-semibold text-emerald-700 text-sm tabular-nums">
                          +₹{b.ownerEarnings || Math.round(b.totalAmount * 0.88)}
                        </span>
                        <p className="text-[11px] text-slate-500">Net Payout</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: MESSAGES & INQUIRIES */}
        {activeTab === "messages" && (
          <div className="bg-white rounded-xl p-6 border border-slate-200 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Driver Inquiries
            </h2>

            <div className="divide-y divide-slate-200">
              {myListings.map((l) => {
                const history = messages[l.id];
                if (!history || history.length === 0) return null;
                const lastMsg = history[history.length - 1];

                return (
                  <div
                    key={l.id}
                    onClick={() => setSelectedChatListing(l)}
                    className="py-3.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50 px-3 rounded-lg transition-colors duration-150"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center font-semibold text-sm">
                        {l.title.charAt(0)}
                      </div>
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">{l.title}</h4>
                        <p className="text-xs text-slate-500 line-clamp-1">
                          {lastMsg.sender === "customer" ? "Driver: " : "You: "} {lastMsg.text}
                        </p>
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <span className="text-[11px] text-slate-400">{lastMsg.timestamp}</span>
                      <span className="block text-xs font-medium text-emerald-700">Open chat →</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <AddListingModal
        isOpen={showAddListing}
        onClose={() => setShowAddListing(false)}
      />

      <ChatModal
        isOpen={!!selectedChatListing}
        listing={selectedChatListing}
        onClose={() => setSelectedChatListing(null)}
      />
    </div>
  );
}
