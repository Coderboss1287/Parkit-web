import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  Lock,
  Clock,
  ShieldCheck,
  Wallet,
  CalendarCheck2
} from "lucide-react";
import ParkitLogo from "./ParkitLogo";

const CLIP_EASE = [0.76, 0, 0.24, 1];
const HEADLINE_LINES = ["Find it.", "Rent it.", "Park it."];

const ROW_A_BAYS = ["A-01", "A-02", "A-03", "A-04", "A-05", "A-06"];
const ROW_B_BAYS = ["B-01", "B-02", "B-03", "B-04", "B-05", "B-06"];
const SURROUNDING_BAYS = [
  "A-01",
  "A-02",
  "A-03",
  "A-05",
  "A-06",
  "B-01",
  "B-02",
  "B-03",
  "B-04",
  "B-05",
  "B-06"
];

const INITIAL_OCCUPIED_BAYS = {
  "A-01": true,
  "A-02": false,
  "A-03": true,
  "A-05": true,
  "A-06": false,
  "B-01": true,
  "B-02": true,
  "B-03": false,
  "B-04": true,
  "B-05": false,
  "B-06": true
};

const KEY_FACTS = [
  { label: "From ₹30/hr", subtext: "Verified host & public bays" },
  { label: "4-Digit Gate PIN", subtext: "Instant check-in access" },
  { label: "Time-Locked", subtext: "Zero double-booking guarantee" }
];

function TopDownCar({ isReserved = false, facingDown = false }) {
  return (
    <svg
      viewBox="0 0 28 48"
      aria-hidden="true"
      className={`w-6 h-10 flex-shrink-0 ${facingDown ? "rotate-180" : ""}`}
    >
      {/* Mirrors */}
      <rect
        x="1"
        y="16"
        width="3"
        height="4.5"
        rx="1.2"
        fill={isReserved ? "#DBEAFE" : "#334155"}
      />
      <rect
        x="24"
        y="16"
        width="3"
        height="4.5"
        rx="1.2"
        fill={isReserved ? "#DBEAFE" : "#334155"}
      />
      {/* Main body */}
      <rect
        x="4"
        y="2"
        width="20"
        height="44"
        rx="6"
        fill={isReserved ? "#FFFFFF" : "#0F172A"}
      />
      {/* Front windshield */}
      <path
        d="M7.5 13 C7.5 10.5, 20.5 10.5, 20.5 13 L19.5 19.5 L8.5 19.5 Z"
        fill={isReserved ? "#1D4ED8" : "#475569"}
      />
      {/* Cabin roof */}
      <rect
        x="8"
        y="20.5"
        width="12"
        height="11.5"
        rx="2"
        fill={isReserved ? "#EFF6FF" : "#1E293B"}
      />
      {/* Rear windshield */}
      <path
        d="M8.5 33 L19.5 33 L20.2 38 C20.2 39.5, 7.8 39.5, 7.8 38 Z"
        fill={isReserved ? "#1D4ED8" : "#475569"}
      />
      {/* Headlights */}
      <rect
        x="6.5"
        y="3.5"
        width="3.5"
        height="1.6"
        rx="0.8"
        fill={isReserved ? "#93C5FD" : "#CBD5E1"}
      />
      <rect
        x="18"
        y="3.5"
        width="3.5"
        height="1.6"
        rx="0.8"
        fill={isReserved ? "#93C5FD" : "#CBD5E1"}
      />
    </svg>
  );
}

function ParkingBayTile({ bayId, isOccupied, isRowB }) {
  const isReservedBay = bayId === "A-04";

  if (isReservedBay) {
    return (
      <div
        aria-label="Your Space Bay A-04 reserved"
        className="h-24 rounded-lg bg-[#1D4ED8] border border-[#1D4ED8] px-1 py-1.5 flex flex-col items-center justify-between text-white overflow-hidden"
      >
        <span className="text-[9px] font-semibold tracking-tight leading-none text-blue-100 tabular-nums">
          Locked
        </span>
        <TopDownCar isReserved />
        <span className="text-[9px] font-semibold leading-tight text-center text-white">
          Your Space · A-04
        </span>
      </div>
    );
  }

  return (
    <div
      className={`h-24 rounded-lg border px-1 py-1.5 flex flex-col items-center justify-between overflow-hidden transition-colors duration-300 ${
        isOccupied
          ? "bg-slate-100 border-[#E2E8F0] text-[#475569]"
          : "bg-[#FFFFFF] border-dashed border-slate-300 text-[#475569]"
      }`}
    >
      <span className="text-[10px] font-semibold tracking-tight text-[#0F172A] tabular-nums">
        {bayId}
      </span>

      <div className="relative w-full flex-1 flex items-center justify-center overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {isOccupied ? (
            <motion.div
              key="car-in"
              initial={{ opacity: 0, y: isRowB ? -18 : 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: isRowB ? -18 : 18 }}
              transition={{ duration: 0.45, ease: "easeInOut" }}
              className="flex items-center justify-center"
            >
              <TopDownCar facingDown={isRowB} />
            </motion.div>
          ) : (
            <motion.span
              key="bay-open"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="text-[10px] font-medium text-emerald-700"
            >
              Open
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function OpeningIntro({
  isAuthenticated = false,
  isAuthLoading = false,
  onContinue,
  onListSpace,
  onSkipToExplore
}) {
  const showAuthenticatedLabel = !isAuthLoading && isAuthenticated;
  const [previewTab, setPreviewTab] = useState("driver"); // 'driver' | 'host'
  const [occupiedBays, setOccupiedBays] = useState(INITIAL_OCCUPIED_BAYS);

  useEffect(() => {
    if (previewTab !== "driver") return;

    const timer = setInterval(() => {
      setOccupiedBays((prev) => {
        const next = { ...prev };
        const toggleCount = Math.random() < 0.5 ? 1 : 2;
        const pool = [...SURROUNDING_BAYS].sort(() => Math.random() - 0.5);
        const picks = pool.slice(0, toggleCount);

        picks.forEach((bayId) => {
          const currentlyOpen = SURROUNDING_BAYS.filter((id) => !next[id]).length;
          if (!next[bayId] && currentlyOpen <= 2) {
            // Keep at least 2 surrounding bays open for visual clarity
            const occupiedPool = SURROUNDING_BAYS.filter((id) => next[id]);
            if (occupiedPool.length > 0) {
              const bayToFree =
                occupiedPool[Math.floor(Math.random() * occupiedPool.length)];
              next[bayToFree] = false;
            }
            return;
          }
          if (next[bayId] && currentlyOpen >= 7) {
            return;
          }
          next[bayId] = !next[bayId];
        });

        return next;
      });
    }, 2500);

    return () => clearInterval(timer);
  }, [previewTab]);

  const openBayCount = SURROUNDING_BAYS.filter((bayId) => !occupiedBays[bayId]).length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="min-h-screen bg-[#FFFFFF] flex flex-col justify-between px-4 sm:px-6 lg:px-8 py-6 sm:py-8 text-[#0F172A]"
    >
      {/* Minimal Top Bar */}
      <header className="max-w-6xl mx-auto w-full flex items-center justify-between pb-5 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 flex-shrink-0 flex items-center justify-center">
            <ParkitLogo className="w-full h-full object-contain" />
          </div>
          <span className="text-lg font-bold tracking-tight text-[#0F172A]">
            PARKIT
          </span>
        </div>

        <div className="flex items-center gap-4">
          {!showAuthenticatedLabel && onSkipToExplore && (
            <button
              type="button"
              onClick={onSkipToExplore}
              className="text-xs font-medium text-[#475569] hover:text-[#0F172A] transition-colors duration-150 cursor-pointer"
            >
              Skip to Explore
            </button>
          )}
          <span className="text-xs font-medium text-[#475569]">
            {showAuthenticatedLabel ? "Signed in" : "Pan-India"}
          </span>
        </div>
      </header>

      {/* Main 2-Column Split Viewport */}
      <main className="max-w-6xl mx-auto w-full my-auto py-8 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Column: Slogan, CTAs & Key Facts */}
          <div className="lg:col-span-6">
            <h1 className="text-5xl sm:text-6xl xl:text-[72px] font-bold tracking-tight text-[#0F172A] leading-[1.04]">
              {HEADLINE_LINES.map((line, index) => (
                <span key={line} className="block overflow-hidden pb-1">
                  <motion.span
                    initial={{ y: "110%", opacity: 0 }}
                    animate={{ y: "0%", opacity: 1 }}
                    transition={{
                      duration: 0.65,
                      delay: 0.08 + index * 0.12,
                      ease: CLIP_EASE
                    }}
                    className="block"
                  >
                    {line}
                  </motion.span>
                </span>
              ))}
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.42, ease: CLIP_EASE }}
              className="mt-5 text-base sm:text-lg text-[#475569] max-w-lg leading-relaxed"
            >
              Verified off-street parking across residential societies, corporate
              hubs, and public lots.
            </motion.p>

            {/* Primary CTA + Secondary Link */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.54, ease: CLIP_EASE }}
              className="mt-7 flex flex-wrap items-center gap-4"
            >
              <button
                type="button"
                onClick={onContinue}
                className="px-6 py-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
              >
                <span>Enter PARKIT</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={onListSpace}
                className="px-3 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] transition-colors duration-150 cursor-pointer"
              >
                List a Space
              </button>
            </motion.div>

            {/* Bottom 3-Column Key Facts Strip */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.62, ease: CLIP_EASE }}
              className="border-t border-[#E2E8F0] pt-6 mt-8 grid grid-cols-1 sm:grid-cols-3 gap-5"
            >
              {KEY_FACTS.map((fact) => (
                <div key={fact.label}>
                  <p className="text-sm font-bold text-[#0F172A] tabular-nums">
                    {fact.label}
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5 leading-snug">
                    {fact.subtext}
                  </p>
                </div>
              ))}
            </motion.div>
          </div>

          {/* Right Column: Interactive Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.25, ease: CLIP_EASE }}
            className="lg:col-span-6"
          >
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:p-6">
              {/* Top Segmented Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div
                  role="tablist"
                  aria-label="PARKIT preview perspective"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-1"
                >
                  {[
                    { id: "driver", label: "Driver Pass" },
                    { id: "host", label: "Host Earnings" }
                  ].map((tab) => {
                    const isActive = previewTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setPreviewTab(tab.id)}
                        className={`relative px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                          isActive
                            ? "bg-[#0F172A] text-white"
                            : "text-[#475569] hover:text-[#0F172A]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <span className="text-xs font-medium text-[#475569] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                  <span>
                    {previewTab === "driver" ? "Double-booking protected" : "88% owner payout"}
                  </span>
                </span>
              </div>

              <AnimatePresence mode="wait">
                {previewTab === "driver" ? (
                  <motion.div
                    key="driver-pass-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className="space-y-4"
                  >
                    {/* Driver Pass Reservation Summary */}
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">
                          Bay A-04 • Gated Covered Slot
                        </span>
                        <span className="px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-mono font-semibold text-[#1D4ED8] tabular-nums">
                          Gate PIN: 4829
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                        <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#475569]" strokeWidth={1.75} />
                          <span>10:00 – 13:00</span>
                        </span>
                        <span className="font-medium text-emerald-700 tabular-nums">
                          {openBayCount} {openBayCount === 1 ? "bay" : "bays"} open nearby • Live status
                        </span>
                      </div>
                    </div>

                    {/* Architectural Top-Down Parking Lot Grid */}
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5 sm:p-4">
                      {/* Row A */}
                      <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
                        {ROW_A_BAYS.map((bayId) => (
                          <ParkingBayTile
                            key={bayId}
                            bayId={bayId}
                            isOccupied={Boolean(occupiedBays[bayId])}
                            isRowB={false}
                          />
                        ))}
                      </div>

                      {/* Central Driving Lane */}
                      <div className="my-2.5 py-1.5 px-3 rounded border-y border-dashed border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between text-[10px] font-medium tracking-wider text-[#475569]">
                        <span>ENTRY →</span>
                        <span className="flex-1 mx-3 border-t border-dashed border-slate-300" />
                        <span>EXIT →</span>
                      </div>

                      {/* Row B */}
                      <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
                        {ROW_B_BAYS.map((bayId) => (
                          <ParkingBayTile
                            key={bayId}
                            bayId={bayId}
                            isOccupied={Boolean(occupiedBays[bayId])}
                            isRowB={true}
                          />
                        ))}
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="host-earnings-view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className="space-y-4"
                  >
                    {/* Host Bay Header Card */}
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">
                          Driveway Bay #1 • Active
                        </span>
                        <span className="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
                          Auto-approved bookings
                        </span>
                      </div>

                      <div className="mt-4 pt-4 border-t border-[#E2E8F0] flex items-end justify-between gap-4">
                        <div>
                          <span className="text-xs font-medium text-[#475569] block">
                            Net Host Payout
                          </span>
                          <span className="text-2xl font-bold text-[#0F172A] tabular-nums mt-0.5 block">
                            ₹1,840 this week
                          </span>
                        </div>
                        <Wallet className="w-5 h-5 text-[#1D4ED8]" strokeWidth={1.75} />
                      </div>
                    </div>

                    {/* Itemized Weekly Ledger */}
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] divide-y divide-[#E2E8F0]">
                      <div className="p-4 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5">
                          <Lock className="w-4 h-4 text-[#1D4ED8]" strokeWidth={1.75} />
                          <div>
                            <p className="font-semibold text-[#0F172A]">Morning Slot • Locked</p>
                            <p className="text-[#475569]">10:00 – 13:00 • Sedan</p>
                          </div>
                        </div>
                        <span className="font-semibold text-[#0F172A] tabular-nums">₹180</span>
                      </div>

                      <div className="p-4 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5">
                          <CalendarCheck2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                          <div>
                            <p className="font-semibold text-[#0F172A]">Weekly Reservations</p>
                            <p className="text-[#475569]">11 completed • 0 conflicts</p>
                          </div>
                        </div>
                        <span className="font-semibold text-emerald-700 tabular-nums">88% share</span>
                      </div>

                      <div className="p-4 flex items-center justify-between text-xs text-[#475569]">
                        <span>Control daily availability &amp; block dates</span>
                        <button
                          type="button"
                          onClick={onListSpace}
                          className="font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Open Host View</span>
                          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </main>

      {/* Clean Minimal Hairline Footer */}
      <footer className="max-w-6xl mx-auto w-full pt-5 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#475569]">
        <span>PARKIT</span>
        <span>Off-street &amp; public parking marketplace</span>
      </footer>
    </motion.div>
  );
}
