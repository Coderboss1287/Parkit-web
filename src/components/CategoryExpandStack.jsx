import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import {
  Home,
  Building2,
  Briefcase,
  Building,
  ShoppingBag,
  HeartPulse,
  Ticket,
  MapPin,
  Plus,
  X,
  ArrowRight,
  Check
} from "lucide-react";
import { PARKING_CATEGORIES } from "../data/categories";

const CATEGORY_STACK_META = {
  private: {
    displayTitle: "Private Parking",
    ctaLabel: "Private",
    icon: Home,
    perks: ["Private Driveway", "Direct Host Chat", "Flexible Hours"]
  },
  residential: {
    displayTitle: "Residential / Society",
    ctaLabel: "Residential",
    icon: Building2,
    perks: ["Gated Access", "24/7 CCTV", "Visitor Bay"]
  },
  office: {
    displayTitle: "Office Parking",
    ctaLabel: "Office",
    icon: Briefcase,
    perks: ["Covered Canopy", "24/7 CCTV", "Instant Gate PIN"]
  },
  commercial: {
    displayTitle: "Commercial Building",
    ctaLabel: "Commercial",
    icon: Building,
    perks: ["Multi-Level Access", "Gate Security", "EV Bays Available"]
  },
  mall: {
    displayTitle: "Mall / Shopping Complex",
    ctaLabel: "Mall",
    icon: ShoppingBag,
    perks: ["Covered Canopy", "Fast Entry Lanes", "Valet & Self-Park"]
  },
  hospital: {
    displayTitle: "Hospital Parking",
    ctaLabel: "Hospital",
    icon: HeartPulse,
    perks: ["Priority Proximity", "Step-Free Access", "24/7 Attendant"]
  },
  event: {
    displayTitle: "Event Parking",
    ctaLabel: "Event",
    icon: Ticket,
    perks: ["Reserved Bay Hold", "Managed Exit Flow", "Fixed Hourly Rate"]
  },
  other: {
    displayTitle: "Public & Other",
    ctaLabel: "Public & Other",
    icon: MapPin,
    perks: ["Transit Proximity", "Open & Paved Lots", "Instant Gate PIN"]
  }
};

const SPRING_TRANSITION = {
  type: "spring",
  stiffness: 380,
  damping: 32
};

export default function CategoryExpandStack({ onExploreCategory }) {
  const [expandedId, setExpandedId] = useState(null);
  const expandedCardRef = useRef(null);

  const categories = PARKING_CATEGORIES.map((cat) => {
    const meta = CATEGORY_STACK_META[cat.id] || {};
    return {
      ...cat,
      displayTitle: meta.displayTitle || cat.name,
      ctaLabel: meta.ctaLabel || cat.shortName || cat.name,
      icon: meta.icon || Building2,
      perks: meta.perks || ["Verified Access", "Upfront Pricing"]
    };
  });

  // Collapse expanded card on outside click or Escape key
  useEffect(() => {
    if (!expandedId) return;

    const handleOutsideClick = (event) => {
      if (
        expandedCardRef.current &&
        !expandedCardRef.current.contains(event.target) &&
        !event.target.closest?.("[data-category-row-button]")
      ) {
        setExpandedId(null);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setExpandedId(null);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [expandedId]);

  const handleToggleRow = (categoryId) => {
    setExpandedId((prev) => (prev === categoryId ? null : categoryId));
  };

  return (
    <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-b border-[#E2E8F0]">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Clean Section Header */}
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
            Parking Categories
          </h2>
          <p className="text-sm text-[#475569] mt-2 leading-relaxed">
            Browse residential driveways, corporate basements, commercial towers, and public lots. Select any category to inspect amenities and jump directly into matching spaces.
          </p>
        </div>

        {/* Right: Minimal Card Expand Vertical Stack */}
        <div className="lg:col-span-7 w-full max-w-2xl lg:ml-auto">
          <LayoutGroup id="parkit-category-expand-stack">
            <div className="space-y-2.5">
              {categories.map((cat) => {
                const Icon = cat.icon;
                const isExpanded = expandedId === cat.id;

                return (
                  <motion.div
                    key={cat.id}
                    ref={isExpanded ? expandedCardRef : null}
                    layout
                    transition={{ layout: SPRING_TRANSITION }}
                    className={`rounded-2xl border bg-[#FFFFFF] overflow-hidden transition-colors duration-150 ${
                      isExpanded
                        ? "border-[#0F172A] shadow-sm"
                        : "border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-slate-300"
                    }`}
                  >
                    {/* Collapsed 56px Header Bar */}
                    <button
                      type="button"
                      data-category-row-button
                      onClick={() => handleToggleRow(cat.id)}
                      aria-expanded={isExpanded}
                      className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center flex-shrink-0 transition-colors duration-150 ${
                            isExpanded
                              ? "bg-[#0F172A] border-[#0F172A] text-white"
                              : "bg-[#F8FAFC] border-[#E2E8F0] text-[#0F172A]"
                          }`}
                        >
                          <Icon className="w-4 h-4" strokeWidth={1.75} />
                        </div>
                        <span className="text-sm font-semibold text-[#0F172A] truncate">
                          {cat.displayTitle}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 flex-shrink-0">
                        <span className="text-xs font-medium text-[#475569] tabular-nums whitespace-nowrap">
                          From ₹{cat.baseHourlyPrice}/hr
                        </span>
                        <span
                          className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors duration-150 ${
                            isExpanded
                              ? "border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A]"
                              : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                          }`}
                        >
                          {isExpanded ? (
                            <X className="w-3.5 h-3.5" strokeWidth={2} />
                          ) : (
                            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                          )}
                        </span>
                      </div>
                    </button>

                    {/* Expanded Details Body */}
                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          key="expanded-content"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{
                            height: SPRING_TRANSITION,
                            opacity: { duration: 0.16, ease: "easeOut" }
                          }}
                          className="overflow-hidden"
                        >
                          <div className="px-5 pb-5 pt-3 border-t border-[#E2E8F0] space-y-4">
                            <p className="text-sm text-[#475569] leading-relaxed">
                              {cat.description}
                            </p>

                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="flex flex-wrap items-center gap-2">
                                {cat.perks.map((perk) => (
                                  <span
                                    key={perk}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
                                  >
                                    <Check
                                      className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0"
                                      strokeWidth={2}
                                    />
                                    <span>{perk}</span>
                                  </span>
                                ))}
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onExploreCategory(cat.id);
                                }}
                                className="px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 cursor-pointer flex-shrink-0"
                              >
                                <span>Explore {cat.ctaLabel}</span>
                                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </div>
          </LayoutGroup>
        </div>
      </div>
    </section>
  );
}
