import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Calendar,
  Clock,
  MapPin,
  Car,
  QrCode,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Navigation,
  FileText
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { formatInr } from "../utils/pricingEngine";

export default function MyBookingsModal({ isOpen, onClose }) {
  const {
    user,
    isAuthenticated,
    bookings,
    refreshBookings,
    cancelBooking,
    setChatListing,
    listings,
    setShowAuthModal,
    setAuthInitialMode
  } = useApp();
  const [activeTab, setActiveTab] = useState("all"); // 'all' | 'confirmed' | 'completed' | 'cancelled'
  const [cancellingBookingId, setCancellingBookingId] = useState(null);
  const [cancelError, setCancelError] = useState("");

  useEffect(() => {
    if (isOpen && isAuthenticated && user?.id && refreshBookings) {
      refreshBookings();
    }
  }, [isOpen, isAuthenticated, user?.id, refreshBookings]);

  if (!isOpen) return null;

  // Filter bookings strictly scoped to the active authenticated user
  const userBookings =
    isAuthenticated && user
      ? bookings.filter(
        (b) =>
          (user.id && b.userId === user.id) ||
          (user.email && b.userEmail?.toLowerCase() === user.email.toLowerCase())
      )
      : [];

  const filteredBookings = userBookings.filter((b) => {
    if (activeTab === "all") return true;
    if (activeTab === "confirmed") {
      return b.status === "confirmed" || b.status === "checked_in";
    }
    return b.status === activeTab;
  });

  const handleConfirmCancel = async (id) => {
    setCancelError("");
    try {
      await cancelBooking(id);
      setCancellingBookingId(null);
    } catch (err) {
      setCancelError(err?.message || "Unable to cancel booking.");
    }
  };

  if (!isAuthenticated || !user) {
    return (
      <AnimatePresence>
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 12 }}
            className="w-full max-w-md bg-white rounded-xl shadow-lg border border-slate-200 p-7 text-center space-y-4"
          >
            <div className="flex justify-end">
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors duration-150 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
              </button>
            </div>
            <div className="w-11 h-11 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center mx-auto">
              <Calendar className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Sign In Required</h3>
            <p className="text-xs text-slate-600">
              Sign in to view your reservations, gate verification PINs, and receipts.
            </p>
            <button
              onClick={() => {
                onClose();
                setAuthInitialMode("login");
                setShowAuthModal(true);
              }}
              className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors duration-150 cursor-pointer"
            >
              Sign In
            </button>
          </motion.div>
        </div>
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          className="relative w-full max-w-2xl bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col"
        >
          {/* Header */}
          <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-5 h-5 text-blue-700" strokeWidth={1.75} />
              <div>
                <h3 className="font-semibold text-base text-slate-900 tracking-tight">My Bookings</h3>
                <p className="text-xs text-slate-500">
                  {user ? `Reservations for ${user.email}` : "Manage reservations, gate PINs, and receipts"}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors duration-150 cursor-pointer"
              aria-label="Close bookings"
            >
              <X className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
            </button>
          </div>

          {/* Filter Tabs */}
          <div className="px-6 py-3 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto bg-slate-50">
            {[
              { id: "all", label: "All", count: userBookings.length },
              {
                id: "confirmed",
                label: "Active",
                count: userBookings.filter((b) => b.status === "confirmed" || b.status === "checked_in").length
              },
              { id: "completed", label: "Completed", count: userBookings.filter((b) => b.status === "completed").length },
              { id: "cancelled", label: "Cancelled", count: userBookings.filter((b) => b.status === "cancelled").length }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${activeTab === tab.id
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                  }`}
              >
                <span>{tab.label}</span>
                <span className="text-xs opacity-75 tabular-nums">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Bookings List */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#F8FAFC]">
            {cancelError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" strokeWidth={1.75} />
                <span>{cancelError}</span>
              </div>
            )}
            {filteredBookings.length === 0 ? (
              <div className="py-12 text-center text-slate-500 space-y-2">
                <Calendar className="w-8 h-8 mx-auto text-slate-300" strokeWidth={1.75} />
                <p className="text-sm font-semibold text-slate-900">No bookings in this view</p>
                <p className="text-xs text-slate-500">Explore nearby spots on the map to reserve a parking space.</p>
              </div>
            ) : (
              filteredBookings.map((b) => {
                const targetListing = listings.find((l) => l.id === b.listingId);

                return (
                  <div
                    key={b.id}
                    className="bg-white rounded-xl p-5 border border-slate-200 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                            {b.id}
                          </span>
                          {b.status === "checked_in" && (
                            <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Checked In
                            </span>
                          )}
                          {b.status === "confirmed" && (
                            <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-[#1D4ED8] border border-blue-200">
                              Active
                            </span>
                          )}
                          {b.status === "completed" && (
                            <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                              Completed
                            </span>
                          )}
                          {b.status === "cancelled" && (
                            <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
                              Cancelled
                            </span>
                          )}
                        </div>
                        <h4 className="text-base font-semibold text-slate-900 mt-1.5">
                          {b.listingTitle}
                        </h4>
                        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                          <span>{b.address}</span>
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-lg font-semibold text-slate-900 tabular-nums">
                          ₹{formatInr(b.totalAmount)}
                        </span>
                        <p className="text-xs font-medium mt-0.5">
                          {b.paymentStatus === "paid" ? (
                            <span className="text-emerald-700">
                              Paid · {(b.paymentMethod || "Online").toUpperCase()}
                            </span>
                          ) : b.paymentMethod === "upi" ? (
                            <span className="text-amber-700">
                              UPI · Pay on Arrival
                            </span>
                          ) : (
                            <span className="text-amber-700">
                              Pay at Gate
                            </span>
                          )}
                        </p>
                        {b.transactionId && (
                          <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {b.transactionId}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Booking Details Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-200 text-xs text-slate-600">
                      <div>
                        <span className="text-xs text-slate-500 block">Date</span>
                        <strong className="text-slate-900 font-medium">{b.date}</strong>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">Time Window</span>
                        <strong className="text-slate-900 font-medium tabular-nums">
                          {b.startTime} – {b.endTime}
                        </strong>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">Vehicle Plate</span>
                        <strong className="text-slate-900 font-medium">{b.licensePlate || b.vehicleNumber || "—"}</strong>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">Gate PIN</span>
                        <strong className="text-blue-700 font-mono font-semibold">{b.gatePin || b.pinCode}</strong>
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs">
                      <div className="text-xs text-slate-500">
                        Host: <strong className="text-slate-800 font-medium">{b.ownerName || targetListing?.owner?.name || "Verified Host"}</strong>
                        {(b.ownerPhone || targetListing?.owner?.maskedPhone)
                          ? ` (${b.ownerPhone || targetListing?.owner?.maskedPhone})`
                          : ""}
                      </div>

                      <div className="flex items-center gap-2">
                        {targetListing && (
                          <button
                            onClick={() => {
                              onClose();
                              setChatListing(targetListing);
                            }}
                            className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50 transition-colors duration-150 flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-blue-700" strokeWidth={1.75} />
                            <span>Message Host</span>
                          </button>
                        )}

                        {b.status === "confirmed" && (
                          <button
                            onClick={() => setCancellingBookingId(b.id)}
                            className="px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 font-medium rounded-lg transition-colors duration-150 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Cancel confirmation inline panel */}
                    {cancellingBookingId === b.id && (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-2 text-xs text-rose-900">
                        <p className="font-medium flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-rose-600" strokeWidth={1.75} />
                          Cancel this reservation?
                        </p>
                        <p className="text-xs text-slate-600">
                          ₹{b.totalAmount} will be refunded and the slot will be released.
                        </p>
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            onClick={() => setCancellingBookingId(null)}
                            className="px-3 py-1.5 bg-white border border-slate-300 rounded-md text-slate-700 font-medium hover:bg-slate-50 cursor-pointer"
                          >
                            Keep Booking
                          </button>
                          <button
                            onClick={() => handleConfirmCancel(b.id)}
                            className="px-3 py-1.5 bg-rose-600 text-white rounded-md font-medium hover:bg-rose-700 cursor-pointer"
                          >
                            Confirm Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
