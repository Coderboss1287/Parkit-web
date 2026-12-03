import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  MapPin,
  Calendar,
  Clock,
  Car,
  Home,
  Building2,
  Briefcase,
  Building,
  ShoppingBag,
  HeartPulse,
  Ticket,
  ArrowRight,
  ChevronDown,
  Check
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { PARKING_CATEGORIES, MAJOR_INDIAN_HUBS } from "../data/categories";
import ParkingFlowShowcase from "./ParkingFlowShowcase";

const CATEGORY_DOCK_CONFIG = {
  private: {
    tabLabel: "Private",
    icon: Home,
    perks: ["Gated Driveway", "Direct Host Chat", "Flexible Hours"]
  },
  residential: {
    tabLabel: "Residential",
    icon: Building2,
    perks: ["Gated Access", "24/7 CCTV", "Dedicated Visitor Bay"]
  },
  office: {
    tabLabel: "Office",
    icon: Briefcase,
    perks: ["Covered Basement", "24/7 CCTV", "Weekday & Weekend Passes"]
  },
  commercial: {
    tabLabel: "Commercial",
    icon: Building,
    perks: ["Multi-Level Tower", "Gate Security", "EV Bays Available"]
  },
  mall: {
    tabLabel: "Mall",
    icon: ShoppingBag,
    perks: ["Covered Canopy", "Fast Entry Lanes", "Valet & Self-Park"]
  },
  hospital: {
    tabLabel: "Hospital",
    icon: HeartPulse,
    perks: ["Priority Proximity", "Step-Free Access", "24/7 Attendant"]
  },
  event: {
    tabLabel: "Event",
    icon: Ticket,
    perks: ["Guaranteed Slot Hold", "Managed Exit Flow", "Fixed Hourly Rate"]
  },
  other: {
    tabLabel: "Public & Other",
    icon: MapPin,
    perks: ["Transit Proximity", "Open & Paved Lots", "All Vehicle Sizes"]
  }
};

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

export default function LandingPage() {
  const { changeMode, selectSearchLocation, setSelectedCategoryFilter } = useApp();

  const [locality, setLocality] = useState("Mumbai, Maharashtra");
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("13:00");
  const [activeCategoryId, setActiveCategoryId] = useState("private");
  const [openFaq, setOpenFaq] = useState(0);

  const enrichedCategories = PARKING_CATEGORIES.map((cat) => {
    const meta = CATEGORY_DOCK_CONFIG[cat.id] || {};
    return {
      ...cat,
      tabLabel: meta.tabLabel || cat.shortName || cat.name,
      icon: meta.icon || Building2,
      perks: meta.perks || ["Verified Location", "Upfront Pricing"]
    };
  });

  const activeCategory =
    enrichedCategories.find((cat) => cat.id === activeCategoryId) || enrichedCategories[0];
  const ActiveCategoryIcon = activeCategory?.icon || Building2;

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const chosen = MAJOR_INDIAN_HUBS.find((h) => h.name === locality);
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

  return (
    <div className="min-h-screen bg-[#FFFFFF] overflow-x-clip">
      {/* 1. HERO SECTION */}
      <section className="bg-[#FFFFFF] border-b border-[#E2E8F0] py-10 sm:py-14 px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="max-w-5xl mx-auto"
        >
          <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-10">
            <h1 className="text-3xl sm:text-5xl font-bold text-[#0F172A] tracking-tight leading-tight">
              Find and reserve verified parking across India.
            </h1>

            <p className="mt-4 text-sm sm:text-base text-[#475569] leading-relaxed">
              Search real-time availability from local hosts and public parking lots.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 mt-7">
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
          </div>

          {/* Location & Time Search Bar */}
          <div className="max-w-4xl mx-auto bg-[#F8FAFC] rounded-xl p-4 sm:p-5 border border-[#E2E8F0]">
            <form onSubmit={handleHeroSearch} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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

      {/* 3. PARKING CATEGORIES (Interactive Horizontal Dock + Spotlight) */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="mb-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            Parking Categories
          </h2>
          <p className="text-sm text-[#475569] mt-1">
            Browse residential driveways, corporate basements, commercial towers, and public lots.
          </p>
        </div>

        {/* Horizontal Interactive Dock */}
        <div
          role="tablist"
          aria-label="Parking categories"
          className="flex items-center gap-2 overflow-x-auto pb-2 md:flex-wrap md:overflow-visible md:pb-0"
        >
          {enrichedCategories.map((cat) => {
            const Icon = cat.icon;
            const isActive = cat.id === activeCategory.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveCategoryId(cat.id)}
                className={`relative px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 transition-colors duration-150 cursor-pointer border ${
                  isActive
                    ? "border-[#0F172A] text-white"
                    : "bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:border-slate-300"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="parkit-category-dock-active"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-[7px] bg-[#0F172A]"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.75} />
                <span className="relative z-10">{cat.tabLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Single Clean Spotlight Bar */}
        <div className="mt-4 rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeCategory.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="flex flex-col lg:flex-row lg:items-center justify-between gap-6"
            >
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="w-9 h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-center text-[#0F172A] flex-shrink-0">
                    <ActiveCategoryIcon className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight">
                    {activeCategory.name}
                  </h3>
                  <span className="px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#1D4ED8] tabular-nums">
                    From ₹{activeCategory.baseHourlyPrice}/hr
                  </span>
                </div>

                <p className="text-sm text-[#475569] leading-relaxed">
                  {activeCategory.description}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {activeCategory.perks.map((perk) => (
                    <span
                      key={perk}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" strokeWidth={2} />
                      <span>{perk}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center lg:pl-6 lg:border-l lg:border-[#E2E8F0] flex-shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (setSelectedCategoryFilter) setSelectedCategoryFilter(activeCategory.id);
                    changeMode("rent_it");
                  }}
                  className="w-full sm:w-auto px-5 py-3 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 cursor-pointer"
                >
                  <span>Explore {activeCategory.tabLabel}</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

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
                  className={`w-4 h-4 text-slate-500 flex-shrink-0 transition-transform duration-150 ${
                    openFaq === idx ? "rotate-180 text-slate-900" : ""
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
