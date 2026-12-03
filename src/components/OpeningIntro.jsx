import React from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import ParkitLogo from "./ParkitLogo";

const CLIP_EASE = [0.76, 0, 0.24, 1];
const HEADLINE_LINES = ["Find it.", "Reserve it.", "Park it."];

export default function OpeningIntro({
  isAuthenticated = false,
  isAuthLoading = false,
  onContinue,
  onSkipToExplore
}) {
  const showAuthenticatedLabel = !isAuthLoading && isAuthenticated;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="min-h-screen bg-white flex flex-col justify-between px-6 py-10 text-[#0F172A]"
    >
      {/* Minimal Top Bar */}
      <header className="max-w-5xl mx-auto w-full flex items-center justify-between pb-6 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 flex-shrink-0 flex items-center justify-center">
            <ParkitLogo className="w-full h-full object-contain" />
          </div>
          <span className="text-lg font-bold tracking-tight text-[#0F172A]">
            PARKIT
          </span>
        </div>

        <span className="text-xs font-medium text-[#475569]">
          {showAuthenticatedLabel ? "Signed in" : "India"}
        </span>
      </header>

      {/* Centerpiece Staggered Line-by-Line Masked Text Reveal */}
      <main className="max-w-5xl mx-auto w-full py-12 my-auto">
        <div className="max-w-3xl">
          <h1 className="text-5xl sm:text-7xl lg:text-[82px] font-bold tracking-tight text-[#0F172A] leading-[1.04]">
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
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.46, ease: CLIP_EASE }}
            className="mt-6 text-base sm:text-lg text-[#475569] max-w-xl leading-relaxed"
          >
            Verified off-street parking across residential societies, corporate
            hubs, and public lots.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.6, ease: CLIP_EASE }}
            className="mt-9 flex flex-wrap items-center gap-5"
          >
            <button
              type="button"
              onClick={onContinue}
              className="px-6 py-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              <span>
                {showAuthenticatedLabel ? "Enter PARKIT" : "Continue to Sign In"}
              </span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>

            {!showAuthenticatedLabel && onSkipToExplore && (
              <button
                type="button"
                onClick={onSkipToExplore}
                className="text-sm font-medium text-[#475569] hover:text-[#0F172A] transition-colors duration-150 cursor-pointer"
              >
                Skip to Explore
              </button>
            )}
          </motion.div>
        </div>
      </main>

      {/* Clean Minimal Hairline Footer */}
      <footer className="max-w-5xl mx-auto w-full pt-6 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#475569]">
        <span>PARKIT</span>
        <span>Off-street &amp; public parking marketplace</span>
      </footer>
    </motion.div>
  );
}
