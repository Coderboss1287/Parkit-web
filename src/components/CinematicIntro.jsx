import React, { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, MapPin, LocateFixed, Building2, Compass } from "lucide-react";
import { useApp } from "../context/AppContext";
import { MAJOR_INDIAN_HUBS } from "../data/categories";
import ParkitLogo from "./ParkitLogo";

const REVEAL_EASE = [0.22, 1, 0.36, 1];

const CAPABILITY_PILLARS = [
  {
    index: "01",
    title: "Pan-India Coverage",
    description:
      "Search verified private driveways, society bays, and public parking lots strictly within your chosen radius."
  },
  {
    index: "02",
    title: "Upfront Slot Details",
    description:
      "Compare hourly rates, canopy cover, CCTV, EV charging, and entry hours before leaving home."
  },
  {
    index: "03",
    title: "Itemized Reservations",
    description:
      "Review exact base rates, platform fees, and GST with an instant digital booking pass and masked host chat."
  }
];

export default function CinematicIntro({ onComplete }) {
  const { user, selectSearchLocation, setUserLocation } = useApp();
  const [selectedHub, setSelectedHub] = useState("Mumbai, Maharashtra");
  const [isLocating, setIsLocating] = useState(false);

  const handleEnterWorkspace = useCallback(
    (targetMode = "rent_it", preferredAuthMode = "signup", customCoords = null) => {
      if (customCoords && selectSearchLocation) {
        selectSearchLocation(customCoords);
      } else {
        const chosenHub = MAJOR_INDIAN_HUBS.find((hub) => hub.name === selectedHub);
        if (chosenHub && selectSearchLocation) {
          selectSearchLocation({
            lat: chosenHub.lat,
            lng: chosenHub.lng,
            label: chosenHub.name,
            isLiveLocation: false
          });
        }
      }
      onComplete(targetMode, preferredAuthMode);
    },
    [onComplete, selectSearchLocation, selectedHub]
  );

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const coords = {
          lat: Number(pos.coords.latitude),
          lng: Number(pos.coords.longitude)
        };
        if (setUserLocation) setUserLocation(coords);
        handleEnterWorkspace("rent_it", "signup", {
          ...coords,
          label: "My Current Location (GPS)",
          isLiveLocation: true
        });
      },
      () => {
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    handleEnterWorkspace("rent_it", "signup");
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Enter") return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === "input" || tag === "select" || tag === "textarea" || tag === "button") {
        return;
      }
      e.preventDefault();
      handleEnterWorkspace("rent_it", "signup");
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleEnterWorkspace]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.24, ease: "easeOut" }}
      className="fixed inset-0 z-[45] bg-[#FFFFFF] text-[#0F172A] overflow-y-auto flex flex-col justify-between"
    >
      {/* Minimal Editorial Header */}
      <header className="w-full h-16 border-b border-[#E2E8F0] bg-[#FFFFFF] flex-shrink-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 flex-shrink-0 flex items-center justify-center">
              <ParkitLogo className="w-full h-full object-contain" />
            </div>
            <span className="text-lg font-bold tracking-tight text-[#0F172A]">PARKIT</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => handleEnterWorkspace("landing", "signup")}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-slate-50 transition-colors duration-150 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Explore</span>
            </button>

            <button
              type="button"
              onClick={() => handleEnterWorkspace("give_to_rent", "signup")}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-slate-50 transition-colors duration-150 cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>List Your Space</span>
            </button>

            {!user && (
              <button
                type="button"
                onClick={() => handleEnterWorkspace("rent_it", "login")}
                className="px-3.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] hover:bg-slate-50 text-xs font-medium text-[#0F172A] transition-colors duration-150 cursor-pointer"
              >
                Log in
              </button>
            )}

            <button
              type="button"
              onClick={() => handleEnterWorkspace("rent_it", "signup")}
              className="px-3.5 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <span>Find Parking</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Typographic Hero Viewport */}
      <main className="flex-1 flex flex-col justify-center max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="max-w-4xl">
          {/* Staggered Masked Editorial Headline Reveal */}
          <h1 className="text-4xl sm:text-6xl lg:text-[64px] font-bold tracking-tight text-[#0F172A] leading-[1.06]">
            <span className="block overflow-hidden pb-1">
              <motion.span
                initial={{ y: "100%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                transition={{ duration: 0.45, ease: REVEAL_EASE }}
                className="block"
              >
                Park anywhere in India,
              </motion.span>
            </span>
            <span className="block overflow-hidden pb-1">
              <motion.span
                initial={{ y: "100%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                transition={{ duration: 0.45, delay: 0.1, ease: REVEAL_EASE }}
                className="block text-[#475569]"
              >
                without the guesswork.
              </motion.span>
            </span>
          </h1>

          {/* Staggered Subcopy */}
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.22, ease: REVEAL_EASE }}
            className="mt-6 text-base sm:text-lg text-[#475569] max-w-2xl leading-relaxed"
          >
            Search real-time availability from verified local hosts and nearby public
            parking lots across Indian cities, transit stations, and commercial hubs.
          </motion.p>

          {/* Staggered Quick Search Bar & Primary CTA */}
          <motion.form
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.32, ease: REVEAL_EASE }}
            onSubmit={handleSearchSubmit}
            className="mt-9 max-w-2xl rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm flex flex-col sm:flex-row sm:items-stretch divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0] overflow-hidden"
          >
            <div className="flex-1 min-w-0 flex items-center gap-2.5 px-4 py-3">
              <MapPin className="w-4 h-4 text-[#475569] flex-shrink-0" strokeWidth={1.75} />
              <select
                aria-label="Select city or hub"
                value={selectedHub}
                onChange={(e) => setSelectedHub(e.target.value)}
                className="w-full min-w-0 bg-transparent text-sm font-medium text-[#0F172A] focus:outline-none cursor-pointer"
              >
                {MAJOR_INDIAN_HUBS.map((hub) => (
                  <option key={hub.name} value={hub.name}>
                    {hub.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center px-3 py-2 sm:py-0 flex-shrink-0">
              <button
                type="button"
                onClick={handleUseGps}
                disabled={isLocating}
                className="w-full sm:w-auto px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#1D4ED8] hover:bg-blue-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-60"
              >
                <LocateFixed className={`w-3.5 h-3.5 ${isLocating ? "animate-spin" : ""}`} strokeWidth={1.75} />
                <span>{isLocating ? "Locating..." : "Use GPS"}</span>
              </button>
            </div>

            <button
              type="submit"
              className="px-6 py-3.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 cursor-pointer flex-shrink-0"
            >
              <span>Explore Map</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </motion.form>

          {/* Clean Secondary Links */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.42, ease: REVEAL_EASE }}
            className="mt-6 flex flex-wrap items-center gap-4 text-xs sm:text-sm"
          >
            <button
              type="button"
              onClick={() => handleEnterWorkspace("landing", "signup")}
              className="font-medium text-[#0F172A] hover:text-[#1D4ED8] inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <span>Browse Overview</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>

            <span className="h-3.5 w-px bg-[#E2E8F0]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => handleEnterWorkspace("give_to_rent", "signup")}
              className="font-medium text-[#475569] hover:text-[#0F172A] transition-colors duration-150 cursor-pointer"
            >
              List a parking space
            </button>

            <span className="hidden md:inline h-3.5 w-px bg-[#E2E8F0]" aria-hidden="true" />

            <span className="hidden md:inline text-xs text-[#475569]">
              Press Enter to open map
            </span>
          </motion.div>
        </div>
      </main>

      {/* Architectural Hairline Summary Strip */}
      <footer className="w-full border-t border-[#E2E8F0] bg-[#FFFFFF] flex-shrink-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
          {CAPABILITY_PILLARS.map((item, idx) => (
            <motion.div
              key={item.index}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.46 + idx * 0.06, ease: REVEAL_EASE }}
              className="py-5 sm:py-6 sm:px-6 first:sm:pl-0 last:sm:pr-0"
            >
              <span className="text-xs font-mono text-[#475569] tabular-nums">
                {item.index}
              </span>
              <h2 className="mt-1.5 text-sm font-semibold text-[#0F172A]">
                {item.title}
              </h2>
              <p className="mt-1 text-xs text-[#475569] leading-relaxed">
                {item.description}
              </p>
            </motion.div>
          ))}
        </div>
      </footer>
    </motion.div>
  );
}
