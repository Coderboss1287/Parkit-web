import React, { useRef, useState } from "react";
import {
  motion,
  AnimatePresence,
  useScroll,
  useTransform,
  useMotionValueEvent
} from "framer-motion";
import {
  Search,
  Calendar,
  KeyRound,
  MapPin,
  Clock,
  Navigation,
  ShieldCheck,
  ArrowRight,
  Check
} from "lucide-react";

const FLOW_STEPS = [
  {
    id: "search",
    number: "1",
    shortLabel: "Search Location",
    label: "Step 1 · Search Location",
    title: "Search location",
    description:
      "Filter verified host bays and nearby public parking lots by city, landmark, 6-digit PIN code, radius, and amenities.",
    icon: Search
  },
  {
    id: "reserve",
    number: "2",
    shortLabel: "Reserve Slot",
    label: "Step 2 · Reserve Slot",
    title: "Reserve slot",
    description:
      "Lock your exact arrival window with no double-booking, review an itemized Base Rate and Taxes & Fees summary, and pay via UPI, Card, or at the gate.",
    icon: Calendar
  },
  {
    id: "park",
    number: "3",
    shortLabel: "Park & Go",
    label: "Step 3 · Park & Go",
    title: "Park & go",
    description:
      "Navigate straight to the entrance and present your verified 4-digit gate PIN for fast check-in.",
    icon: KeyRound
  }
];

export default function ParkingFlowShowcase({ onFindParking, onListSpace }) {
  const containerRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasManualSelection, setHasManualSelection] = useState(false);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start 75%", "end 45%"]
  });

  const progressHeight = useTransform(scrollYProgress, [0, 1], ["33.33%", "100%"]);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    if (hasManualSelection) return;
    if (latest < 0.34) {
      if (activeIndex !== 0) setActiveIndex(0);
    } else if (latest < 0.68) {
      if (activeIndex !== 1) setActiveIndex(1);
    } else if (activeIndex !== 2) {
      setActiveIndex(2);
    }
  });

  const handleSelectStep = (idx) => {
    setHasManualSelection(true);
    setActiveIndex(idx);
  };

  const activeStep = FLOW_STEPS[activeIndex] || FLOW_STEPS[0];

  return (
    <section
      ref={containerRef}
      className="py-16 px-4 sm:px-6 lg:px-8 bg-[#FFFFFF] border-b border-[#E2E8F0]"
    >
      <div className="max-w-7xl mx-auto">
        {/* Section Header + Flow Progression Indicator */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[#E2E8F0]">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
              Three steps from search to parked
            </h2>
            <p className="text-sm text-[#475569] mt-1.5 max-w-2xl">
              Built for predictable off-street parking across residential complexes, business hubs, and public lots.
            </p>
          </div>

          {/* Interactive Step Breadcrumb */}
          <div
            className="inline-flex items-center gap-2 text-xs font-medium text-[#475569]"
            aria-label="PARKIT flow stages"
          >
            {FLOW_STEPS.map((step, idx) => (
              <React.Fragment key={step.id}>
                <button
                  type="button"
                  onClick={() => handleSelectStep(idx)}
                  className={`px-2.5 py-1 rounded-md border transition-colors duration-150 cursor-pointer ${
                    activeIndex === idx
                      ? "bg-[#0F172A] text-white border-[#0F172A]"
                      : "bg-[#FFFFFF] text-[#475569] border-[#E2E8F0] hover:text-[#0F172A]"
                  }`}
                >
                  {step.number}. {step.shortLabel}
                </button>
                {idx < FLOW_STEPS.length - 1 && (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Scroll-Linked Interactive Two-Column Showcase */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 pt-8 items-start">
          {/* Left: Vertical Step List with Scroll Progress Track */}
          <div className="lg:col-span-5 relative pl-5">
            <div
              className="absolute left-0 top-0 bottom-0 w-0.5 bg-slate-200"
              aria-hidden="true"
            >
              <motion.div
                style={{ height: hasManualSelection ? `${((activeIndex + 1) / 3) * 100}%` : progressHeight }}
                className="w-full bg-[#1D4ED8] transition-all duration-200"
              />
            </div>

            <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
              {FLOW_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const isActive = activeIndex === idx;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => handleSelectStep(idx)}
                    className={`w-full text-left py-5 px-4 transition-colors duration-150 cursor-pointer relative block ${
                      isActive ? "bg-slate-50" : "bg-[#FFFFFF] hover:bg-slate-50/60"
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="parkit-flow-active-bar"
                        transition={{ type: "spring", stiffness: 360, damping: 32 }}
                        className="absolute left-0 top-0 bottom-0 w-0.5 bg-[#1D4ED8]"
                      />
                    )}
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors duration-150 ${
                          isActive
                            ? "bg-[#1D4ED8] border-[#1D4ED8] text-white"
                            : "bg-[#FFFFFF] border-[#E2E8F0] text-[#475569]"
                        }`}
                      >
                        <Icon className="w-4 h-4" strokeWidth={1.75} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#475569] tabular-nums">
                            {step.label}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-[#0F172A] mt-1">
                          {step.title}
                        </h3>
                        <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
                          {step.description}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onFindParking}
                className="px-4 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium rounded-lg transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Open Parking Map</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={onListSpace}
                className="px-4 py-2 bg-[#FFFFFF] hover:bg-slate-50 border border-[#E2E8F0] text-[#0F172A] text-xs font-medium rounded-lg transition-colors duration-150 cursor-pointer"
              >
                Host Portal
              </button>
            </div>
          </div>

          {/* Right: Flat Minimalist Interactive State Preview */}
          <div className="lg:col-span-7">
            <div className="bg-[#FFFFFF] rounded-xl border border-[#E2E8F0] overflow-hidden">
              {/* Top Bar */}
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-medium text-[#0F172A]">
                  <span className="font-semibold text-[#1D4ED8] tabular-nums">
                    Step {activeStep.number}
                  </span>
                  <span className="text-[#475569]">· {activeStep.shortLabel}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectStep(Math.max(0, activeIndex - 1))}
                    disabled={activeIndex === 0}
                    className="px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-[#FFFFFF] text-xs font-medium text-[#475569] hover:text-[#0F172A] disabled:opacity-40 cursor-pointer transition-colors duration-150"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectStep(Math.min(FLOW_STEPS.length - 1, activeIndex + 1))}
                    disabled={activeIndex === FLOW_STEPS.length - 1}
                    className="px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-[#FFFFFF] text-xs font-medium text-[#475569] hover:text-[#0F172A] disabled:opacity-40 cursor-pointer transition-colors duration-150"
                  >
                    Next
                  </button>
                </div>
              </div>

              {/* Animated Preview Body */}
              <div className="p-6 min-h-[300px] flex flex-col justify-between">
                <AnimatePresence mode="wait">
                  {activeIndex === 0 && (
                    <motion.div
                      key="preview-search"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <div className="flex items-center gap-2 px-3.5 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs text-[#475569]">
                        <Search className="w-4 h-4 text-[#1D4ED8] flex-shrink-0" strokeWidth={1.75} />
                        <span className="truncate font-medium text-[#0F172A]">
                          Koramangala, Bengaluru · Within 5 km
                        </span>
                      </div>

                      <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg overflow-hidden">
                        <div className="p-4 flex items-center justify-between gap-3 bg-[#FFFFFF]">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] truncate">
                              Covered Society Basement Bay
                            </p>
                            <p className="text-xs text-[#475569] flex items-center gap-1.5 mt-0.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                              <span>400 m away · Covered · EV Charger</span>
                            </p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <span className="text-sm font-semibold text-[#0F172A] tabular-nums">₹60</span>
                            <span className="text-xs text-[#475569]">/hr</span>
                          </div>
                        </div>

                        <div className="p-4 flex items-center justify-between gap-3 bg-[#FFFFFF]">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] truncate">
                              Civic Commercial Parking Lot
                            </p>
                            <p className="text-xs text-[#475569] flex items-center gap-1.5 mt-0.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
                              <span>750 m away · Public Lot · 24/7 Access</span>
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium flex-shrink-0">
                            Public
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeIndex === 1 && (
                    <motion.div
                      key="preview-reserve"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                          <span className="text-[#475569] block">Selected Window</span>
                          <strong className="text-[#0F172A] font-semibold mt-0.5 block tabular-nums">
                            10:00 – 13:00 (3 hrs)
                          </strong>
                        </div>
                        <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                          <span className="text-[#475569] block">Payment Method</span>
                          <strong className="text-[#0F172A] font-semibold mt-0.5 block">
                            UPI / Card / Pay at Gate
                          </strong>
                        </div>
                      </div>

                      <div className="border-t border-[#E2E8F0] pt-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-[#475569]">
                          <span>Base Rate (₹60/hr × 3 hrs)</span>
                          <span className="font-medium text-[#0F172A] tabular-nums">₹180</span>
                        </div>
                        <div className="flex items-center justify-between text-[#475569]">
                          <span>Taxes &amp; Fees</span>
                          <span className="font-medium text-[#0F172A] tabular-nums">₹26</span>
                        </div>
                        <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between">
                          <span className="font-semibold text-sm text-[#0F172A]">Total</span>
                          <span className="font-semibold text-base text-[#0F172A] tabular-nums">₹206</span>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeIndex === 2 && (
                    <motion.div
                      key="preview-park"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center flex-shrink-0">
                            <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-[#0F172A]">
                              Booking Confirmed
                            </p>
                            <p className="text-xs text-[#475569]">
                              Bay held for your arrival window
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-[#475569] block">Gate PIN</span>
                          <span className="text-xl font-semibold font-mono tracking-wider text-[#1D4ED8]">
                            4829
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs border-t border-[#E2E8F0] pt-4">
                        <div className="flex items-center gap-2 text-[#475569]">
                          <Navigation className="w-4 h-4 text-[#1D4ED8] flex-shrink-0" strokeWidth={1.75} />
                          <span>Turn-by-turn entrance route</span>
                        </div>
                        <div className="flex items-center gap-2 text-[#475569]">
                          <Clock className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                          <span>Instant check-in at gate</span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="pt-5 mt-5 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 text-xs text-[#475569]">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                    <span>Zero double-bookings with time-slot locking</span>
                  </span>
                  <button
                    type="button"
                    onClick={onFindParking}
                    className="font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Explore live spots</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
