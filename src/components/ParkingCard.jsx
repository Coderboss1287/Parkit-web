import React from "react";
import {
  MapPin,
  Clock,
  Zap,
  Eye,
  MessageSquare,
  Phone,
  Navigation,
  ExternalLink,
  Bookmark,
  Globe
} from "lucide-react";
import { PARKING_CATEGORIES } from "../data/categories";
import { sanitizeImageUrl } from "../utils/security";
import { buildGoogleMapsNavigateUrl } from "../services/officialParkingService";

export default function ParkingCard({
  listing,
  distanceMeters,
  onSelect,
  onOpenDetails,
  onChat,
  onCall,
  isSelected,
  isSaved = false,
  onToggleSave,
  flat = false
}) {
  const isOfficial = Boolean(listing.isVerifiedOfficial);
  const categoryInfo = PARKING_CATEGORIES.find((c) => c.id === listing.category) || {
    name: listing.category,
    shortName: listing.category
  };

  const formattedDistance = React.useMemo(() => {
    if (listing.distanceKm !== undefined && listing.distanceKm !== null) {
      return listing.distanceKm < 1
        ? `${Math.round(listing.distanceKm * 1000)} m`
        : `${listing.distanceKm.toFixed(1)} km`;
    }
    if (distanceMeters !== undefined && distanceMeters !== null) {
      return distanceMeters < 1000
        ? `${distanceMeters} m`
        : `${(distanceMeters / 1000).toFixed(1)} km`;
    }
    return null;
  }, [listing.distanceKm, distanceMeters]);

  const googleMapsUrl = isOfficial
    ? buildGoogleMapsNavigateUrl(listing.lat, listing.lng)
    : "";

  return (
    <div
      id={`parking-card-${listing.id}`}
      onClick={onSelect}
      className={`${flat
          ? `p-4 border-b border-slate-200 transition-colors duration-150 cursor-pointer flex flex-col justify-between ${isSelected
            ? isOfficial
              ? "bg-emerald-50/40 border-l-2 border-l-emerald-700"
              : "bg-blue-50/40 border-l-2 border-l-blue-700"
            : "bg-white hover:bg-slate-50"
          }`
          : `bg-white rounded-xl p-4 border transition-colors duration-150 cursor-pointer flex flex-col justify-between ${isSelected
            ? isOfficial
              ? "border-emerald-700 ring-1 ring-emerald-700"
              : "border-blue-700 ring-1 ring-blue-700"
            : "border-slate-200 hover:border-slate-300"
          }`
        }`}
    >
      <div>
        {/* Image & Minimalist Price/Type Badges */}
        <div className={`relative w-full ${flat ? "h-36" : "h-40"} rounded-lg overflow-hidden mb-3 bg-slate-100`}>
          <img
            src={sanitizeImageUrl(listing.image)}
            alt={listing.title}
            className="w-full h-full object-cover"
          />

          <div className="absolute top-2.5 left-2.5">
            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/95 text-slate-900 inline-flex items-center gap-1 whitespace-nowrap">
              {isOfficial && <Globe className="w-3 h-3 text-emerald-700" strokeWidth={1.75} />}
              <span>{isOfficial ? "Public Lot" : categoryInfo.shortName || categoryInfo.name}</span>
            </span>
          </div>

          {isOfficial ? (
            <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-emerald-700 text-white font-semibold text-xs whitespace-nowrap">
              {listing.officialMeta?.feeStatus === "Free" ? "Free" : "Public"}
            </div>
          ) : (
            <div className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-md bg-slate-900 text-white font-semibold text-xs tabular-nums whitespace-nowrap">
              ₹{listing.hourlyPrice}
              <span className="text-[11px] font-normal text-slate-300">/hr</span>
            </div>
          )}
        </div>

        {/* Title, Rating & Address */}
        <div className="mb-2.5">
          <div className="flex items-baseline justify-between gap-3 mb-1">
            <h3
              title={listing.title}
              className="text-sm font-semibold text-slate-900 leading-snug line-clamp-1 min-w-0 flex-1"
            >
              {listing.title}
            </h3>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 whitespace-nowrap flex-shrink-0 tabular-nums">
              <span className="text-amber-500">★</span>
              <span>{listing.rating}</span>
              <span className="font-normal text-slate-400">({listing.reviewCount})</span>
            </span>
          </div>
          <p className="text-xs text-slate-600 flex items-start gap-1.5 leading-relaxed line-clamp-2">
            <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
            <span>{listing.address}</span>
          </p>
        </div>

        {/* Hours & Distance */}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600 py-2 border-y border-slate-100 mb-3">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
            <Clock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" strokeWidth={1.75} />
            <span>
              {listing.schedule?.openTime || "00:00"} – {listing.schedule?.closeTime || "23:59"}
            </span>
          </span>
          {formattedDistance && (
            <span className="font-semibold text-blue-700 inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
              <Navigation className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
              <span>{formattedDistance}</span>
            </span>
          )}
        </div>

        {/* Compact Amenity Tags */}
        <div className="flex flex-wrap items-center gap-1.5 mb-3.5">
          {!listing.isAvailable && (
            <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-100 text-slate-600 text-[11px] font-medium inline-flex items-center whitespace-nowrap">
              Unavailable
            </span>
          )}
          {listing.isCovered && (
            <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-medium inline-flex items-center whitespace-nowrap">
              Covered
            </span>
          )}
          {isOfficial ? (
            <>
              <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-medium inline-flex items-center whitespace-nowrap">
                {listing.officialMeta?.parkingType || "Public Parking"}
              </span>
              {listing.officialMeta?.feeStatus && (
                <span className="h-6 px-2 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-medium inline-flex items-center whitespace-nowrap">
                  {listing.officialMeta.feeStatus}
                </span>
              )}
              {listing.officialMeta?.capacity && (
                <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-medium inline-flex items-center whitespace-nowrap tabular-nums">
                  {listing.officialMeta.capacity} bays
                </span>
              )}
            </>
          ) : (
            <>
              {listing.hasCCTV && (
                <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-medium inline-flex items-center whitespace-nowrap">
                  CCTV
                </span>
              )}
              {listing.hasSecurity && (
                <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-medium inline-flex items-center whitespace-nowrap">
                  24/7 Guard
                </span>
              )}
              {listing.hasEVCharging && (
                <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap">
                  <Zap className="w-3 h-3 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                  <span>EV</span>
                </span>
              )}
              {listing.dailyPrice && (
                <span className="h-6 px-2 rounded-md border border-slate-200 bg-slate-50 text-slate-600 text-[11px] font-medium inline-flex items-center whitespace-nowrap tabular-nums">
                  ₹{listing.dailyPrice}/day
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Actions */}
      {isOfficial ? (
        <div className="flex items-center gap-2">
          {onToggleSave && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(listing.id);
              }}
              className={`p-2 rounded-lg border transition-colors duration-150 flex items-center justify-center cursor-pointer ${isSaved
                  ? "border-amber-300 bg-amber-50 text-amber-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              title={isSaved ? "Saved Spot" : "Bookmark Spot"}
            >
              <Bookmark className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}

          {onOpenDetails && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetails(listing);
              }}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors duration-150 flex items-center justify-center cursor-pointer"
              title="View Details"
            >
              <Eye className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}

          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex-1 py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150"
          >
            <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
            <span>Directions</span>
          </a>
        </div>
      ) : (
        <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
          {onToggleSave && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(listing.id);
              }}
              className={`p-2 rounded-lg border transition-colors duration-150 flex items-center justify-center cursor-pointer ${isSaved
                  ? "border-amber-300 bg-amber-50 text-amber-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              title={isSaved ? "Saved Spot" : "Bookmark Spot"}
            >
              <Bookmark className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChat(listing);
            }}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors duration-150 flex items-center justify-center cursor-pointer"
            title="Message Host"
          >
            <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCall(listing);
            }}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors duration-150 flex items-center justify-center cursor-pointer"
            title="Call Host"
          >
            <Phone className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onOpenDetails) onOpenDetails(listing);
              else onSelect(listing);
            }}
            className="flex-1 py-2 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
          >
            <span>Book Spot</span>
          </button>
        </div>
      )}
    </div>
  );
}
