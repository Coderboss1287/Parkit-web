import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  MessageSquare,
  Send,
  Loader2,
  ArrowRight
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { sanitizeText, sanitizeImageUrl } from "../utils/security";

const SUGGESTED_AI_PROMPTS = [
  "Find covered parking with EV charging",
  "Show affordable parking near offices",
  "Find private driveway parking",
  "Find mall parking under ₹50"
];

export default function ParkitAIModal({ isOpen, onClose, onApplyListingFilter }) {
  const { listings, setSelectedListing, changeMode } = useApp();
  const [query, setQuery] = useState("");
  const [aiResponse, setAiResponse] = useState(null);
  const [isThinking, setIsThinking] = useState(false);

  if (!isOpen) return null;

  const handleRunQuery = (searchPrompt) => {
    const cleaned = sanitizeText(searchPrompt, { maxLength: 160 });
    if (!cleaned) return;
    const text = cleaned.toLowerCase();
    setIsThinking(true);

    setTimeout(() => {
      let matched = listings.filter((l) => {
        let score = 0;
        if (text.includes("office") && l.category === "office") score += 2;
        if (text.includes("private") && l.category === "private") score += 2;
        if (text.includes("mall") && l.category === "mall") score += 2;
        if (text.includes("covered") && l.isCovered) score += 2;
        if (text.includes("ev") && l.hasEVCharging) score += 2;
        if (text.includes("affordable") || text.includes("cheap") || text.includes("50")) {
          if (l.hourlyPrice <= 50) score += 2;
        }
        if (l.title?.toLowerCase().includes(text) || l.address?.toLowerCase().includes(text)) {
          score += 3;
        }
        return score > 0;
      });

      if (matched.length === 0) {
        matched = listings.slice(0, 3);
      }

      setAiResponse({
        query: searchPrompt,
        summary: `Found ${matched.length} verified parking ${matched.length === 1 ? "space" : "spaces"} matching your criteria.`,
        spots: matched
      });
      setIsThinking(false);
    }, 450);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    handleRunQuery(query);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          className="relative w-full max-w-lg bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]"
        >
          {/* Header */}
          <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
                <MessageSquare className="w-4 h-4 text-slate-700" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-slate-900 tracking-tight">
                  PARKIT Assistant
                </h3>
                <p className="text-xs text-slate-500">
                  Filter verified parking by price, location, and amenities
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors duration-150 cursor-pointer"
              aria-label="Close assistant"
            >
              <X className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
            </button>
          </div>

          {/* Quick Prompt Chips */}
          <div className="p-3 bg-slate-50 border-b border-slate-200 overflow-x-auto whitespace-nowrap flex gap-1.5">
            {SUGGESTED_AI_PROMPTS.map((p, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setQuery(p);
                  handleRunQuery(p);
                }}
                className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-medium rounded-md transition-colors duration-150 flex-shrink-0 cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {isThinking && (
              <div className="py-8 text-center space-y-2">
                <Loader2 className="w-6 h-6 text-blue-700 animate-spin mx-auto" strokeWidth={1.75} />
                <p className="text-xs font-medium text-slate-600">Searching verified parking spaces...</p>
              </div>
            )}

            {!isThinking && !aiResponse && (
              <div className="py-8 text-center text-slate-500 space-y-2">
                <MessageSquare className="w-7 h-7 mx-auto text-slate-300" strokeWidth={1.75} />
                <p className="text-sm font-semibold text-slate-900">What kind of parking do you need?</p>
                <p className="text-xs max-w-xs mx-auto text-slate-500">
                  Enter your requirements below or pick a quick search above.
                </p>
              </div>
            )}

            {!isThinking && aiResponse && (
              <div className="space-y-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-medium">
                  {aiResponse.summary}
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
                  {aiResponse.spots.map((spot) => (
                    <div
                      key={spot.id}
                      className="p-3 hover:bg-slate-50 transition-colors duration-150 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={sanitizeImageUrl(spot.image)}
                          alt=""
                          className="w-11 h-11 rounded-lg object-cover flex-shrink-0 border border-slate-200"
                        />
                        <div className="min-w-0">
                          <h4 className="text-xs font-semibold text-slate-900 truncate">
                            {spot.title}
                          </h4>
                          <p className="text-xs text-slate-500 truncate">{spot.address}</p>
                          <span className="text-xs font-semibold text-slate-900 tabular-nums">₹{spot.hourlyPrice}/hr</span>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setSelectedListing(spot);
                          changeMode("rent_it");
                          onClose();
                        }}
                        className="py-1.5 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition-colors duration-150 flex items-center gap-1 flex-shrink-0 cursor-pointer"
                      >
                        <span>View</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Form */}
          <div className="p-3 bg-white border-t border-slate-200">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={160}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask e.g. 'Covered parking with EV charging under ₹50'..."
                className="flex-1 py-2 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 transition-colors duration-150"
              />
              <button
                type="submit"
                className="py-2 px-4 bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors duration-150 font-medium text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" strokeWidth={1.75} />
                <span>Search</span>
              </button>
            </form>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
