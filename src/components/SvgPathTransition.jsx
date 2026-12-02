import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import ParkitLogo from "./ParkitLogo";

export default function SvgPathTransition({ isActive }) {
  return (
    <AnimatePresence mode="wait">
      {isActive && (
        <motion.div
          key="page-transition"
          className="svg-transition-overlay bg-slate-900 flex items-center justify-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.96 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="flex flex-col items-center justify-center text-white">
            <div className="w-12 h-12 rounded-lg bg-white/10 border border-white/15 p-2.5 flex items-center justify-center mb-2.5">
              <ParkitLogo className="w-full h-full object-contain" />
            </div>
            <div className="text-lg font-bold tracking-tight text-white">PARKIT</div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
