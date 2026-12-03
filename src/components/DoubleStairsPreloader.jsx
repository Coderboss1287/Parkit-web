import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import ParkitLogo from "./ParkitLogo";

const STAIR_COUNT = 5;
const STAIR_COLUMNS = [0, 1, 2, 3, 4];
const STAIR_EASE = [0.76, 0, 0.24, 1];
const BASE_CURTAIN_DELAY = 0.8;
const STAGGER_STEP = 0.18;
const CURTAIN_DURATION = 1.1;

export default function DoubleStairsPreloader({ onComplete }) {
  const prefersReducedMotion = useReducedMotion();
  const [isDone, setIsDone] = useState(false);
  const completedRef = useRef(false);

  const handleFinish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setIsDone(true);
    if (onComplete) onComplete();
  }, [onComplete]);

  useEffect(() => {
    const fallbackMs = prefersReducedMotion ? 350 : 2700;
    const timer = setTimeout(handleFinish, fallbackMs);
    return () => clearTimeout(timer);
  }, [handleFinish, prefersReducedMotion]);

  if (isDone) return null;

  if (prefersReducedMotion) {
    return (
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 1 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        onAnimationComplete={handleFinish}
        className="fixed inset-0 z-[9999] pointer-events-none select-none bg-[#0F172A] flex items-center justify-center px-6"
      >
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 sm:w-14 sm:h-14 flex-shrink-0 flex items-center justify-center">
            <ParkitLogo className="w-full h-full object-contain" />
          </div>
          <span className="text-5xl sm:text-6xl md:text-7xl font-extrabold tracking-[0.18em] text-white uppercase">
            PARKIT
          </span>
        </div>
      </motion.div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[9999] pointer-events-none select-none overflow-hidden"
    >
      {/* 5-Column Double Stairs Curtain */}
      <div className="grid grid-cols-5 w-full h-full">
        {STAIR_COLUMNS.map((colIndex) => {
          const delay = BASE_CURTAIN_DELAY + colIndex * STAGGER_STEP;
          const seamClass =
            colIndex < STAIR_COUNT - 1 ? "border-r border-[#1E293B]" : "";
          const isLastColumn = colIndex === STAIR_COUNT - 1;

          return (
            <div
              key={colIndex}
              className="w-full h-full flex flex-col overflow-hidden"
            >
              {/* Top Stair Panel */}
              <motion.div
                initial={{ y: "0%" }}
                animate={{ y: "-100%" }}
                transition={{
                  duration: CURTAIN_DURATION,
                  delay,
                  ease: STAIR_EASE
                }}
                onAnimationComplete={isLastColumn ? handleFinish : undefined}
                className={`flex-1 w-full bg-[#0F172A] ${seamClass}`}
              />

              {/* Bottom Stair Panel */}
              <motion.div
                initial={{ y: "0%" }}
                animate={{ y: "100%" }}
                transition={{
                  duration: CURTAIN_DURATION,
                  delay,
                  ease: STAIR_EASE
                }}
                className={`flex-1 w-full bg-[#0F172A] ${seamClass}`}
              />
            </div>
          );
        })}
      </div>

      {/* Centered PARKIT Display Wordmark & Logo */}
      <motion.div
        initial={{ opacity: 1 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.25, delay: 0.78, ease: "easeOut" }}
        className="absolute inset-0 flex items-center justify-center px-6"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="flex items-center gap-4"
        >
          <div className="w-12 h-12 sm:w-14 sm:h-14 flex-shrink-0 flex items-center justify-center">
            <ParkitLogo className="w-full h-full object-contain" />
          </div>
          <span className="text-5xl sm:text-6xl md:text-7xl font-extrabold tracking-[0.18em] text-white uppercase">
            PARKIT
          </span>
        </motion.div>
      </motion.div>
    </div>
  );
}
