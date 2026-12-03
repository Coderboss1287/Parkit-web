import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

const STAIR_COUNT = 5;
const STAIR_COLUMNS = [0, 1, 2, 3, 4];
const STAIR_EASE = [0.76, 0, 0.24, 1];
const BASE_CURTAIN_DELAY = 0.45;
const STAGGER_STEP = 0.11;
const CURTAIN_DURATION = 0.85;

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
    const fallbackMs = prefersReducedMotion ? 300 : 1900;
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
        className="fixed inset-0 z-[9999] pointer-events-none select-none bg-[#0F172A] flex items-center justify-center"
      >
        <span className="text-white tracking-tight font-semibold text-2xl">
          PARKIT
        </span>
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

      {/* Centered PARKIT Wordmark */}
      <motion.div
        initial={{ opacity: 1 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.30, delay: 0.28, ease: "easeOut" }}
        className="absolute inset-0 flex items-center justify-center"
      >
        <span className="text-white tracking-tight font-semibold text-2xl">
          PARKIT
        </span>
      </motion.div>
    </div>
  );
}
