import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  Search,
  MapPin,
  Calendar,
  Clock,
  Car,
  Building2,
  ArrowRight,
  ChevronDown,
  Check
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { MAJOR_INDIAN_HUBS } from "../data/categories";
import ParkingFlowShowcase from "./ParkingFlowShowcase";
import CategoryExpandStack from "./CategoryExpandStack";

const FAQ_ITEMS = [
  {
    q: "How does PARKIT find nearby parking?",
    a: "Enter any Indian city, locality, landmark, or 6-digit PIN code, or use your current location. PARKIT filters verified host bays and nearby public parking lots strictly within your chosen search radius."
  },
  {
    q: "Can I contact the parking host before booking?",
    a: "Yes. Every host listing includes pre-booking chat and masked phone calling so you can verify gate clearance, vehicle fit, and access hours prior to confirming."
  },
  {
    q: "How do host payouts work?",
    a: "PARKIT retains a 12% service fee covering support and payment processing. Hosts receive the remaining 88% after check-in."
  },
  {
    q: "How are double-bookings prevented?",
    a: "Once a reservation is confirmed for a time window, overlapping requests for that slot are blocked automatically."
  },
  {
    q: "Can I cancel a reservation?",
    a: "Yes. Active reservations can be cancelled before their start time directly from My Bookings."
  }
];

const POPULAR_HUB_SHORTCUTS = [
  { label: "Mumbai", hubName: "Mumbai, Maharashtra" },
  { label: "Navi Mumbai", hubName: "Vashi, Navi Mumbai" },
  { label: "Pune", hubName: "Pune, Maharashtra" },
  { label: "Bengaluru", hubName: "Bengaluru, Karnataka" },
  { label: "Delhi NCR", hubName: "New Delhi, Delhi NCR" }
];

const HUB_SNAPSHOT_ROWS = [
  {
    id: "mum-nav",
    title: "Mumbai & Navi Mumbai",
    subtitle: "From ₹30/hr • Residential & Station Lots",
    hubName: "Mumbai, Maharashtra",
    matchTokens: ["mumbai", "navi mumbai", "thane", "panvel", "vashi", "bandra", "bkc"]
  },
  {
    id: "blr-hyd",
    title: "Bengaluru & Hyderabad",
    subtitle: "From ₹50/hr • Tech Parks & Commercial",
    hubName: "Bengaluru, Karnataka",
    matchTokens: ["bengaluru", "bangalore", "hyderabad", "koramangala", "whitefield", "hitec"]
  },
  {
    id: "del-pun",
    title: "Delhi NCR & Pune",
    subtitle: "From ₹40/hr • Gated Societies & Malls",
    hubName: "New Delhi, Delhi NCR",
    matchTokens: ["delhi", "gurugram", "gurgaon", "noida", "pune", "hinjawadi"]
  }
];

export default function LandingPage() {
  const { listings, changeMode, selectSearchLocation, setSelectedCategoryFilter } = useApp();

  const [locality, setLocality] = useState("Mumbai, Maharashtra");
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("13:00");
  const [openFaq, setOpenFaq] = useState(0);

  const navigateToHub = (hubName) => {
    const chosen = MAJOR_INDIAN_HUBS.find((h) => h.name === hubName);
    if (chosen && selectSearchLocation) {
      selectSearchLocation({
        lat: chosen.lat,
        lng: chosen.lng,
        label: chosen.name,
        isLiveLocation: false
      });
    }
    if (setSelectedCategoryFilter) setSelectedCategoryFilter("all");
    changeMode("rent_it");
  };

  const handleHeroSearch = (e) => {
    e.preventDefault();
    navigateToHub(locality);
  };

  const countOpenBaysForTokens = (tokens) => {
    if (!Array.isArray(listings)) return 0;
    return listings.filter((spot) => {
      if (!spot || spot.isAvailable === false) return false;
      const hay = `${spot.locality || ""} ${spot.city || ""} ${spot.address || ""}`.toLowerCase();
      return tokens.some((tok) => hay.includes(tok));
    }).length;
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] overflow-x-clip">
      {/* 1. HERO SECTION */}
      <section className="bg-[#FFFFFF] border-b border-[#E2E8F0] py-10 sm:py-14 px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start"
        >
          {/* Left Column: Headline, CTAs, Unified Search Bar & Quick Hub Shortcuts */}
          <div className="lg:col-span-7 text-left">
            <h1 className="text-3xl sm:text-5xl font-bold text-[#0F172A] tracking-tight leading-tight max-w-2xl">
              Find and rent verified parking across India.
            </h1>

            <p className="mt-4 text-sm sm:text-base text-[#475569] leading-relaxed max-w-2xl">
              Search real-time off-street availability from verified residential societies, office hubs, and public lots.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-start gap-3 mt-7">
              <button
                type="button"
                onClick={() => {
                  if (setSelectedCategoryFilter) setSelectedCategoryFilter("all");
                  changeMode("rent_it");
                }}
                className="px-6 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-medium text-sm rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Car className="w-4 h-4" strokeWidth={1.75} />
                <span>Find Parking</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => changeMode("give_to_rent")}
                className="px-6 py-3 bg-[#FFFFFF] hover:bg-slate-50 text-[#0F172A] font-medium text-sm rounded-lg border border-[#E2E8F0] transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                <span>List Your Space</span>
              </button>
            </div>

            {/* Unified Location & Time Search Bar */}
            <div className="mt-8 bg-[#F8FAFC] rounded-xl p-4 sm:p-5 border border-[#E2E8F0]">
              <form onSubmit={handleHeroSearch} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#475569]" strokeWidth={1.75} />
                    <span>City or Hub</span>
                  </label>
                  <select
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8]"
                  >
                    {MAJOR_INDIAN_HUBS.map((loc) => (
                      <option key={loc.name} value={loc.name}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1.5 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#475569]" strokeWidth={1.75} />
                    <span>Date</span>
                  </label>
                  <input
                    type="date"
                    value={date}
                    min={new Date().toISOString().split("T")[0]}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1.5 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#475569]" strokeWidth={1.75} />
                    <span>Hours</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#0F172A] text-center focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8]"
                    />
                    <span className="text-[#475569] text-xs">–</span>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#0F172A] text-center focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-medium text-xs sm:text-sm rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Search className="w-4 h-4" strokeWidth={1.75} />
                    <span>Search Parking</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Popular Hub Shortcuts */}
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-[#475569]">
              <span className="font-medium text-[#0F172A]">Popular hubs:</span>
              {POPULAR_HUB_SHORTCUTS.map((hub, idx) => {
                const isSelected = locality === hub.hubName;
                return (
                  <React.Fragment key={hub.label}>
                    {idx > 0 && <span className="text-slate-300" aria-hidden="true">•</span>}
                    <button
                      type="button"
                      onClick={() => setLocality(hub.hubName)}
                      className={`font-medium transition-colors duration-150 cursor-pointer ${isSelected
                          ? "text-[#1D4ED8] underline underline-offset-4"
                          : "text-[#475569] hover:text-[#1D4ED8]"
                        }`}
                    >
                      {hub.label}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Right Column: Live Nearby Availability & Trust Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-6">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Live Hub Snapshot
                </h2>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
                  <span>Real-time bays</span>
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {HUB_SNAPSHOT_ROWS.map((row) => {
                  const openCount = countOpenBaysForTokens(row.matchTokens);
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => navigateToHub(row.hubName)}
                      className="w-full text-left p-3.5 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] hover:border-[#1D4ED8] transition-colors duration-150 flex items-center justify-between gap-3 group cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#0F172A] truncate">
                            {row.title}
                          </span>
                          {openCount > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] font-medium text-[#475569] tabular-nums flex-shrink-0">
                              {openCount} open
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#475569] mt-0.5 truncate">
                          {row.subtitle}
                        </p>
                      </div>
                      <ArrowRight
                        className="w-4 h-4 text-[#475569] group-hover:text-[#1D4ED8] flex-shrink-0 transition-colors duration-150"
                        strokeWidth={1.75}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-[#E2E8F0] pt-4 mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-medium text-[#475569]">
                <span>4-Digit Gate PIN</span>
                <span className="text-slate-300" aria-hidden="true">•</span>
                <span>Instant Check-In</span>
                <span className="text-slate-300" aria-hidden="true">•</span>
                <span>Zero Double-Booking</span>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 2. INTERACTIVE FLOW SHOWCASE (1. Search Location -> 2. Reserve Slot -> 3. Park & Go) */}
      <ParkingFlowShowcase
        onFindParking={() => {
          if (setSelectedCategoryFilter) setSelectedCategoryFilter("all");
          changeMode("rent_it");
        }}
        onListSpace={() => changeMode("give_to_rent")}
      />

      {/* 3. PARKING CATEGORIES (Minimal Card Expand Stack) */}
      <CategoryExpandStack
        onExploreCategory={(categoryId) => {
          if (setSelectedCategoryFilter) setSelectedCategoryFilter(categoryId);
          changeMode("rent_it");
        }}
      />

      {/* 4. BENEFITS & HOST CTA */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Predictable parking without circling the block.
            </h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Reserve off-street bays in residential societies, office complexes, and commercial hubs at transparent hourly rates.
            </p>

            <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
              <div className="py-3.5 flex items-center gap-3">
                <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                <span className="text-xs sm:text-sm text-slate-700">
                  Reserved off-street bays with verified access windows
                </span>
              </div>
              <div className="py-3.5 flex items-center gap-3">
                <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                <span className="text-xs sm:text-sm text-slate-700">
                  Transparent hourly, daily, and monthly rates in INR
                </span>
              </div>
              <div className="py-3.5 flex items-center gap-3">
                <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                <span className="text-xs sm:text-sm text-slate-700">
                  Direct host communication and instant gate verification PIN
                </span>
              </div>
            </div>
          </div>

          {/* Host CTA Box */}
          <div className="bg-slate-900 text-white rounded-xl p-8 border border-slate-800">
            <h3 className="text-2xl font-bold tracking-tight">
              Earn up to ₹25,000/month from your empty bay.
            </h3>
            <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
              List a residential parking slot during work hours or an office space on weekends with full control over access and schedule.
            </p>

            <div className="mt-6">
              <button
                type="button"
                onClick={() => changeMode("give_to_rent")}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-sm rounded-lg transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Start Listing</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FAQ */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto">
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-200">
          {FAQ_ITEMS.map((faq, idx) => (
            <div key={idx}>
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                className="w-full text-left px-5 py-4 text-sm font-medium text-slate-900 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors duration-150 cursor-pointer"
              >
                <span>{faq.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 flex-shrink-0 transition-transform duration-150 ${openFaq === idx ? "rotate-180 text-slate-900" : ""
                    }`}
                  strokeWidth={1.75}
                />
              </button>

              {openFaq === idx && (
                <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {faq.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
