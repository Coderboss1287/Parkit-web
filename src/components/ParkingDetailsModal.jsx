import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  MapPin,
  Clock,
  Shield,
  Zap,
  Car,
  CheckCircle,
  MessageSquare,
  Phone,
  Calendar,
  Share2,
  Bookmark,
  ExternalLink,
  Info,
  Globe,
  Navigation
} from "lucide-react";
import { PARKING_CATEGORIES } from "../data/categories";
import { sanitizeImageUrl } from "../utils/security";
import { buildGoogleMapsNavigateUrl } from "../services/officialParkingService";

export default function ParkingDetailsModal({
  isOpen,
  onClose,
  listing,
  isSaved = false,
  onToggleSave,
  onChat,
  onCall,
  onBook,
  onGetDirections
}) {
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  if (!isOpen || !listing) return null;

  const isOfficial = Boolean(listing.isVerifiedOfficial);
  const googleMapsUrl = isOfficial
    ? buildGoogleMapsNavigateUrl(listing.lat, listing.lng, listing.googleMapsUri)
    : "";

  const categoryInfo = PARKING_CATEGORIES.find((c) => c.id === listing.category) || {
    name: listing.category,
    badgeColor: "bg-slate-100 text-slate-800"
  };

  const images = listing.images && listing.images.length > 0 ? listing.images : [listing.image];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
        >
          {/* Close button */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-white/80 hover:bg-white text-slate-700 shadow-md backdrop-blur-md flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="overflow-y-auto p-6 sm:p-8 space-y-6">
            {/* Image Gallery */}
            <div>
              <div className="relative w-full h-64 sm:h-80 rounded-2xl overflow-hidden bg-slate-100 shadow-inner mb-3">
                <img
                  src={sanitizeImageUrl(images[activeImageIndex])}
                  alt={listing.title}
                  className="w-full h-full object-cover transition-all duration-300"
                />
                <div className="absolute top-4 left-4 flex gap-2">
                  {isOfficial ? (
                    <span className="px-3 py-1 rounded-xl text-xs font-extrabold uppercase tracking-wider bg-gradient-to-r from-indigo-600 to-emerald-600 text-white shadow-md flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5" />
                      <span>{listing.source === "google_maps" ? "Google Maps Official" : "Official Map Lot"}</span>
                    </span>
                  ) : (
                    <span
                      className={`px-3 py-1 rounded-xl text-xs font-extrabold uppercase tracking-wider backdrop-blur-md shadow-md ${categoryInfo.badgeColor}`}
                    >
                      {categoryInfo.name}
                    </span>
                  )}
                  <span className="px-3 py-1 rounded-xl text-xs font-bold bg-white/90 text-slate-800 backdrop-blur-md shadow-md">
                    {listing.isCovered ? "Covered Bay" : "Open Parking"}
                  </span>
                </div>
              </div>

              {images.length > 1 && (
                <div className="flex gap-2">
                  {images.map((img, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveImageIndex(idx)}
                      className={`w-20 h-14 rounded-xl overflow-hidden border-2 transition ${
                        activeImageIndex === idx ? "border-parkit-sky ring-2 ring-blue-200" : "border-slate-200 opacity-70"
                      }`}
                    >
                      <img src={img} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Title, Rating & Pricing / Official Directory Row */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-2xl sm:text-3xl font-black text-parkit-dark tracking-tight">
                  {listing.title}
                </h2>
                <p className="text-sm text-slate-500 flex items-center gap-1.5 mt-1">
                  <MapPin className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <span>{listing.address}</span>
                </p>
                <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
                  {listing.distanceKm !== undefined && (
                    <span className="text-parkit-royal font-bold flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5 text-parkit-sky" />
                      {listing.distanceKm} km away
                    </span>
                  )}
                  <span className="text-amber-500 font-bold flex items-center gap-1">
                    ★ {listing.rating} ({listing.reviewCount} {isOfficial ? "listings / reviews" : "verified reviews"})
                  </span>
                  <span
                    className={`font-semibold px-2 py-0.5 rounded-md ${
                      isOfficial ? "bg-indigo-50 text-indigo-700" : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {isOfficial ? listing.sourceLabel || "Official Public Lot" : "Verified Host Spot"}
                  </span>
                </div>
              </div>

              {/* Pricing / Official Badge Card */}
              <div className="flex items-start gap-2 flex-shrink-0">
                {onToggleSave && (
                  <button
                    type="button"
                    onClick={() => onToggleSave(listing)}
                    className={`px-3 py-2.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                      isSaved
                        ? "bg-amber-50 border-amber-300 text-amber-700"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <Bookmark className="w-4 h-4" />
                    <span>{isSaved ? "Saved" : "Save"}</span>
                  </button>
                )}

                {isOfficial ? (
                  <div className="bg-gradient-to-br from-indigo-50 to-emerald-50 p-3 rounded-2xl border border-indigo-200 text-right">
                    <div className="text-xs font-black uppercase tracking-wider text-indigo-700">
                      Official Fee Status
                    </div>
                    <div className="text-sm font-black text-emerald-800 mt-0.5">
                      {listing.officialMeta?.feeStatus || "Verify On-Site"}
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/90 text-right">
                    <div className="text-2xl font-black text-parkit-royal">
                      ₹{listing.hourlyPrice}
                      <span className="text-xs font-normal text-slate-500">/hr</span>
                    </div>
                    {listing.dailyPrice && (
                      <p className="text-xs text-slate-500 font-medium">₹{listing.dailyPrice} full day</p>
                    )}
                    {listing.monthlyPrice && (
                      <p className="text-[11px] text-parkit-sky font-bold">₹{listing.monthlyPrice}/month</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Description */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                About This Parking Space
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">{listing.description}</p>
            </div>

            {/* Amenities Grid */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                Included Facilities & Amenities
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                  <Car className="w-4 h-4 text-parkit-sky" />
                  <span>{listing.isCovered ? "Covered Canopy" : "Open Layout"}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  <span>{listing.hasSecurity ? "24/7 Gate Guard" : "Gated Key Access"}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                  <Zap className="w-4 h-4 text-purple-600" />
                  <span>{listing.hasEVCharging ? "EV Fast Charging" : "Standard Bay"}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <span>{listing.schedule.openTime} - {listing.schedule.closeTime}</span>
                </div>
              </div>
            </div>

            {/* Official Directory Metadata OR Pre-Booking Host Card */}
            {isOfficial ? (
              <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-indigo-50/80 to-emerald-50/70 border border-indigo-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-indigo-950 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-indigo-600" />
                    <span>Official & Google Maps Directory Details</span>
                  </h4>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white text-emerald-700 border border-emerald-200">
                    {listing.officialMeta?.accessType || "Public Access"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="bg-white/90 p-2.5 rounded-xl border border-indigo-100">
                    <span className="text-[10px] text-slate-400 block font-semibold">Parking Type</span>
                    <strong className="text-slate-800">{listing.officialMeta?.parkingType || "Public Lot"}</strong>
                  </div>
                  <div className="bg-white/90 p-2.5 rounded-xl border border-indigo-100">
                    <span className="text-[10px] text-slate-400 block font-semibold">Operator / Authority</span>
                    <strong className="text-slate-800 truncate block">{listing.officialMeta?.operator || "Municipal"}</strong>
                  </div>
                  <div className="bg-white/90 p-2.5 rounded-xl border border-indigo-100">
                    <span className="text-[10px] text-slate-400 block font-semibold">Capacity / Status</span>
                    <strong className="text-slate-800">
                      {listing.officialMeta?.capacity
                        ? `${listing.officialMeta.capacity} bays`
                        : listing.officialMeta?.openNow === true
                        ? "Open Now"
                        : listing.officialMeta?.openNow === false
                        ? "Closed Now"
                        : "Check On-Site"}
                    </strong>
                  </div>
                </div>

                {Array.isArray(listing.officialMeta?.openingHoursText) &&
                  listing.officialMeta.openingHoursText.length > 0 && (
                    <div className="bg-white/80 p-3 rounded-xl border border-indigo-100 text-[11px] text-slate-600 space-y-0.5">
                      <strong className="text-slate-800 block mb-1">Opening Hours:</strong>
                      {listing.officialMeta.openingHoursText.slice(0, 4).map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
              </div>
            ) : (
              <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-blue-50/60 to-cyan-50/40 border border-blue-200/80 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-parkit-royal text-white font-black text-base flex items-center justify-center shadow-md">
                    {listing.owner.name.charAt(0)}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-parkit-dark flex items-center gap-1.5">
                      <span>{listing.owner.name}</span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                        Verified Host
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      Response time: {listing.owner.responseTime} • Response rate: {listing.owner.responseRate}
                    </p>
                  </div>
                </div>

                {/* Pre-Booking Action Buttons */}
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    onClick={() => onChat(listing)}
                    className="flex-1 sm:flex-none px-4 py-2.5 bg-white border border-slate-200 hover:border-parkit-sky text-parkit-royal font-bold text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Chat With Owner</span>
                  </button>
                  <button
                    onClick={() => onCall(listing)}
                    className="flex-1 sm:flex-none px-4 py-2.5 bg-white border border-slate-200 hover:border-emerald-400 text-emerald-700 font-bold text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call Owner</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Bottom Actions Bar */}
          {isOfficial ? (
            <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs text-slate-500 block">Navigation Mode</span>
                <span className="text-base font-black text-indigo-800">
                  {listing.sourceLabel || "Official Public Parking"}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onGetDirections(listing)}
                  className="px-4 py-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Navigation className="w-4 h-4 text-parkit-royal" />
                  <span>ATLAS Route</span>
                </button>

                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-emerald-600 hover:opacity-95 text-white font-extrabold text-sm rounded-xl shadow-md transition active:scale-[0.98] flex items-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Navigate via Google Maps</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4">
              <div>
                <span className="text-xs text-slate-500 block">Total Hourly Rate</span>
                <span className="text-2xl font-black text-parkit-royal">₹{listing.hourlyPrice}</span>
                <span className="text-xs text-slate-400"> + ₹{Math.round(listing.hourlyPrice * 0.12)} platform fee</span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => onGetDirections(listing)}
                  className="px-4 py-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow-sm"
                >
                  <ExternalLink className="w-4 h-4 text-slate-500" />
                  <span>Directions</span>
                </button>

                <button
                  onClick={() => {
                    onClose();
                    onBook(listing);
                  }}
                  className="px-6 py-3 bg-gradient-to-r from-parkit-royal to-parkit-sky hover:from-[#064294] hover:to-[#2298d4] text-white font-extrabold text-sm rounded-xl shadow-glow-royal transition active:scale-[0.98] flex items-center gap-2"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>Book This Space</span>
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
