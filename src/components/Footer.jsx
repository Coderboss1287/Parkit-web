import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import ParkitLogo from "./ParkitLogo";
import LegalModal from "./LegalModal";
import { LEGAL_CONFIG } from "../utils/legalConfig";

export default function Footer() {
  const { changeMode } = useApp();
  const [legalTab, setLegalTab] = useState(null);

  return (
    <footer className="bg-white text-slate-600 pt-14 pb-10 border-t border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-10 border-b border-slate-200">
          {/* Brand Info */}
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 flex items-center justify-center">
                <ParkitLogo className="w-full h-full object-contain" />
              </div>
              <span className="text-lg font-bold text-slate-900 tracking-tight">PARKIT</span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed max-w-sm">
              Two-sided parking marketplace connecting drivers with verified hosts, residential societies, and commercial bays across India. All pricing in INR (₹).
            </p>
          </div>

          {/* For Drivers */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
              For Drivers
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("rent_it")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  Find Parking Nearby
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("rent_it")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  Public & Transit Lots
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("rent_it")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  Commercial & Office Bays
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("rent_it")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  EV Charging Spots
                </button>
              </li>
            </ul>
          </div>

          {/* For Hosts */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
              For Space Owners
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("give_to_rent")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  List Your Space
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("give_to_rent")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  Pricing Estimator
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("give_to_rent")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  Availability Manager
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => changeMode("give_to_rent")}
                  className="hover:text-slate-900 transition-colors duration-150 cursor-pointer"
                >
                  Host Payouts
                </button>
              </li>
            </ul>
          </div>

          {/* Coverage */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
              Cities Supported
            </h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li>Mumbai & Navi Mumbai</li>
              <li>Pune & Pimpri-Chinchwad</li>
              <li>Bengaluru & Hyderabad</li>
              <li>Delhi NCR & Gurugram</li>
              <li>Chennai, Kolkata & Ahmedabad</li>
              <li>All Indian PIN Codes</li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <p>© 2026 {LEGAL_CONFIG.entityName}</p>
            {LEGAL_CONFIG.physicalAddress && (
              <p className="text-[11px] text-slate-400 mt-0.5">{LEGAL_CONFIG.physicalAddress}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setLegalTab("privacy")}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setLegalTab("terms")}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => setLegalTab("security")}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Security
            </button>
            <button
              type="button"
              onClick={() => setLegalTab("dmca")}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              DMCA / Copyright
            </button>
          </div>
        </div>
      </div>
      <LegalModal
        isOpen={Boolean(legalTab)}
        initialTab={legalTab || "privacy"}
        onClose={() => setLegalTab(null)}
      />
    </footer>
  );
}
