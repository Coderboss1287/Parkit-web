import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Phone,
  CheckCircle2
} from "lucide-react";

export default function CallModal({ isOpen, onClose, listing }) {
  if (!isOpen || !listing) return null;

  const hostPhone = listing.owner?.phone || listing.owner?.maskedPhone || "";
  const rawDigits = hostPhone.replace(/[^0-9+]/g, "");
  const hasDialablePhone = Boolean(hostPhone && !hostPhone.includes("X") && !hostPhone.includes("•") && rawDigits.length >= 10);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          className="relative w-full max-w-sm bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden text-center p-6"
        >
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors duration-150 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
          </button>

          <div className="mb-5 pt-2">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
              <Phone className="w-5 h-5" strokeWidth={1.75} />
            </div>

            <h3 className="text-lg font-semibold text-slate-900">{listing.owner?.name || "Verified Host"}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{listing.owner?.type || "Parking Space Manager"}</p>
            <p className="text-sm font-semibold text-blue-700 mt-2 font-mono">
              {hostPhone || "Shared after booking"}
            </p>
          </div>

          <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-200 mb-5 text-left space-y-1 text-xs text-slate-600">
            <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" strokeWidth={1.75} />
              <span>Verified host contact</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-500">
              {hasDialablePhone ? (
                <>
                  Calling regarding <strong className="text-slate-700 font-medium">{listing.title}</strong> will open your device phone dialer.
                </>
              ) : (
                <>
                  Direct phone details for <strong className="text-slate-700 font-medium">{listing.title}</strong> are unlocked once your booking is confirmed.
                </>
              )}
            </p>
          </div>

          {hasDialablePhone ? (
            <a
              href={`tel:${rawDigits}`}
              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-sm rounded-lg transition-colors duration-150 flex items-center justify-center gap-2"
            >
              <Phone className="w-4 h-4" strokeWidth={1.75} />
              <span>Call Host ({rawDigits})</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 bg-[#0F172A] hover:bg-slate-800 text-white font-medium text-sm rounded-lg transition-colors duration-150 cursor-pointer"
            >
              Close
            </button>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
