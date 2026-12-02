import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import ParkitLogo from "./ParkitLogo";

export default function CinematicIntro({ onComplete }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer1 = setTimeout(() => setStep(1), 500);
    const timer2 = setTimeout(() => setStep(2), 1100);
    const timer3 = setTimeout(() => {
      onComplete();
    }, 2000);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-white text-slate-900">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="flex flex-col items-center text-center px-6 w-full max-w-md"
      >
        <div className="w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-center mb-5">
          <ParkitLogo className="w-full h-full object-contain" />
        </div>

        <div className="text-3xl font-bold tracking-tight text-slate-900">
          PARKIT
        </div>

        <p className="mt-2 text-sm text-slate-600">
          {step === 0 && "Loading availability across India..."}
          {step === 1 && "Connecting verified spaces..."}
          {step === 2 && "Ready"}
        </p>

        <div className="w-48 h-1 bg-slate-100 rounded-full overflow-hidden mt-5">
          <motion.div
            initial={{ width: "20%" }}
            animate={{ width: step === 0 ? "35%" : step === 1 ? "75%" : "100%" }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="h-full bg-blue-700"
          />
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="mt-6 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors duration-150 inline-flex items-center gap-1 cursor-pointer"
        >
          <span>Skip</span>
          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </motion.div>
    </div>
  );
}
