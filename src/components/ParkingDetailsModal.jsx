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
    ? buildGoogleMapsNavigateUrl(listing.lat, listing.lng)
    : "";

  const categoryInfo = PARKING_CATEGORIES.find((c) => c.id === listing.category) || {
    name: listing.category,
    badgeColor: "bg-slate-100 text-slate-800"
  };

  const images = listing.images && listing.images.length > 0 ? listing.images : [listing.image];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          className="relative w-full max-w-3xl bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
        >
          {/* Close button */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 z-20 w-8 h-8 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm flex items-center justify-center transition-colors duration-150 cursor-pointer"
            aria-label="Close details"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <div className="overflow-y-auto p-6 sm:p-8 space-y-6">
            {/* Image Gallery */}
            <div>
              <div className="relative w-full h-64 sm:h-72 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 mb-3">
                <img
                  src={sanitizeImageUrl(images[activeImageIndex])}
                  alt={listing.title}
                  className="w-full h-full object-cover transition-transform duration-150"
                />
                <div className="absolute top-3 left-3 flex gap-2">
                  {isOfficial ? (
                    <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-700 text-white shadow-sm flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Public Parking</span>
                    </span>
                  ) : (
                    <span
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border shadow-sm ${categoryInfo.badgeColor}`}
                    >
                      {categoryInfo.name}
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-white text-slate-800 border border-slate-200 shadow-sm">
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
                      className={`w-20 h-14 rounded-lg overflow-hidden border transition-colors duration-150 cursor-pointer ${
                        activeImageIndex === idx ? "border-blue-700 ring-2 ring-blue-700/20" : "border-slate-200 opacity-75 hover:opacity-100"
                      }`}
                    >
                      <img src={img} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Title, Rating & Pricing / Official Directory Row */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                  {listing.title}
                </h2>
                <p className="text-sm text-slate-600 flex items-center gap-1.5 mt-1">
                  <MapPin className="w-4 h-4 text-slate-400 flex-shrink-0" strokeWidth={1.75} />
                  <span>{listing.address}</span>
                </p>
                <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs">
                  {listing.distanceKm !== undefined && (
                    <span className="text-blue-700 font-medium flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {listing.distanceKm} km away
                    </span>
                  )}
                  <span className="text-slate-700 font-medium flex items-center gap-1">
                    ★ {listing.rating} ({listing.reviewCount} {isOfficial ? "listings" : "reviews"})
                  </span>
                  <span
                    className={`font-medium px-2 py-0.5 rounded-md border ${
                      isOfficial ? "bg-slate-100 text-slate-700 border-slate-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    }`}
                  >
                    {isOfficial ? listing.sourceLabel || "Public Lot" : "Verified Host"}
                  </span>
                </div>
              </div>

              {/* Pricing / Official Badge */}
              <div className="flex items-start gap-2 flex-shrink-0">
                {onToggleSave && (
                  <button
                    type="button"
                    onClick={() => onToggleSave(listing)}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                      isSaved
                        ? "bg-amber-50 border-amber-300 text-amber-700"
                        : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Bookmark className="w-4 h-4" strokeWidth={1.75} />
                    <span>{isSaved ? "Saved" : "Save"}</span>
                  </button>
                )}

                {isOfficial ? (
                  <div className="bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200 text-right">
                    <div className="text-[11px] font-medium text-slate-500">
                      Fee Status
                    </div>
                    <div className="text-sm font-semibold text-emerald-700 mt-0.5">
                      {listing.officialMeta?.feeStatus || "Verify on-site"}
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200 text-right">
                    <div className="text-xl font-semibold text-slate-900 tabular-nums">
                      ₹{listing.hourlyPrice}
                      <span className="text-xs font-normal text-slate-500">/hr</span>
                    </div>
                    {listing.dailyPrice && (
                      <p className="text-xs text-slate-600 tabular-nums">₹{listing.dailyPrice}/day</p>
                    )}
                    {listing.monthlyPrice && (
                      <p className="text-xs text-blue-700 font-medium tabular-nums">₹{listing.monthlyPrice}/mo</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Description */}
            <div>
              <h3 className="text-xs font-medium text-slate-500 mb-1.5">
                About this parking space
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed">{listing.description}</p>
            </div>

            {/* Amenities Grid */}
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-medium text-slate-500 mb-3">
                Facilities &amp; Hours
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs font-medium text-slate-700">
                  <Car className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
                  <span>{listing.isCovered ? "Covered Canopy" : "Open Layout"}</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs font-medium text-slate-700">
                  <Shield className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                  <span>{listing.hasSecurity ? "24/7 Gate Guard" : "Gated Access"}</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs font-medium text-slate-700">
                  <Zap className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
                  <span>{listing.hasEVCharging ? "EV Charging" : "Standard Bay"}</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs font-medium text-slate-700">
                  <Clock className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
                  <span className="tabular-nums">{listing.schedule.openTime} – {listing.schedule.closeTime}</span>
                </div>
              </div>
            </div>

            {/* Official Directory Metadata OR Host Details */}
            {isOfficial ? (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                    <span>Public Parking Details</span>
                  </h4>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {listing.officialMeta?.accessType || "Public Access"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <span className="text-xs text-slate-500 block">Parking Type</span>
                    <strong className="text-slate-900 font-medium">{listing.officialMeta?.parkingType || "Public Lot"}</strong>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">Operator</span>
                    <strong className="text-slate-900 font-medium truncate block">{listing.officialMeta?.operator || "Municipal"}</strong>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">Status</span>
                    <strong className="text-slate-900 font-medium">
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
                    <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 space-y-0.5">
                      <strong className="text-slate-900 font-medium block mb-1">Opening Hours</strong>
                      {listing.officialMeta.openingHoursText.slice(0, 4).map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
              </div>
            ) : (
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-slate-900 text-white font-semibold text-sm flex items-center justify-center">
                    {listing.owner.name.charAt(0)}
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <span>{listing.owner.name}</span>
                      <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                        Verified Host
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      Response time: {listing.owner.responseTime} · Rate: {listing.owner.responseRate}
                    </p>
                  </div>
                </div>

                {/* Host Actions */}
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    onClick={() => onChat(listing)}
                    className="flex-1 sm:flex-none px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium text-xs rounded-lg transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 text-blue-700" strokeWidth={1.75} />
                    <span>Message Host</span>
                  </button>
                  <button
                    onClick={() => onCall(listing)}
                    className="flex-1 sm:flex-none px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium text-xs rounded-lg transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Phone className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                    <span>Call</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Bottom Actions Bar */}
          {isOfficial ? (
            <div className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs text-slate-500 block">Directions</span>
                <span className="text-sm font-semibold text-slate-900">
                  {listing.sourceLabel || "Public Parking"}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onGetDirections(listing)}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-medium text-xs rounded-lg transition-colors duration-150 flex items-center gap-1.5 cursor-pointer"
                >
                  <Navigation className="w-4 h-4 text-blue-700" strokeWidth={1.75} />
                  <span>Show Route</span>
                </button>

                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-lg transition-colors duration-150 flex items-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
                  <span>Open in Maps</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4">
              <div>
                <span className="text-xs text-slate-500 block">Base Rate</span>
                <span className="text-xl font-semibold text-slate-900 tabular-nums">₹{listing.hourlyPrice}</span>
                <span className="text-xs text-slate-500">/hr + fees</span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => onGetDirections(listing)}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-medium text-xs rounded-lg transition-colors duration-150 flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
                  <span>Directions</span>
                </button>

                <button
                  onClick={() => {
                    onClose();
                    onBook(listing);
                  }}
                  className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-medium text-xs rounded-lg transition-colors duration-150 flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle className="w-4 h-4" strokeWidth={1.75} />
                  <span>Book Space</span>
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
