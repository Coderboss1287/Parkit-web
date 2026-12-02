import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Send,
  ShieldCheck,
  CheckCheck
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { sanitizeText } from "../utils/security";

const QUICK_QUESTIONS = [
  "Is this parking available right now?",
  "Can my SUV/large car easily fit?",
  "What is the exact entry gate procedure?",
  "Is 24/7 security guard present at gate?",
  "Can I extend my booking if needed?"
];

export default function ChatModal({ isOpen, onClose, listing }) {
  const {
    user,
    isAuthenticated,
    messages,
    sendChatMessage,
    setBookingListing,
    setShowAuthModal,
    setAuthInitialMode
  } = useApp();
  const [inputText, setInputText] = useState("");
  const [chatError, setChatError] = useState("");
  const [isSending, setIsSending] = useState(false);

  if (!isOpen || !listing) return null;

  const chatHistory = messages[listing.id] || [
    {
      id: "intro-msg",
      sender: "owner",
      text: `Hello! I'm ${listing.owner.name}. Feel free to ask any question about access, gate instructions or vehicle clearances before booking.`,
      timestamp: "Just now",
      date: "Today"
    }
  ];

  const handleDispatchMessage = async (rawText) => {
    setChatError("");
    if (!isAuthenticated || !user) {
      if (setAuthInitialMode) setAuthInitialMode("login");
      if (setShowAuthModal) setShowAuthModal(true);
      setChatError("Please sign in to send messages to space hosts.");
      return;
    }

    const cleaned = sanitizeText(rawText, { maxLength: 500 });
    if (!cleaned || isSending) return;

    setIsSending(true);
    try {
      await sendChatMessage(listing.id, cleaned);
      setInputText("");
    } catch (err) {
      setChatError(err?.message || "Unable to send message right now.");
    } finally {
      setIsSending(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    handleDispatchMessage(inputText);
  };

  const handleQuickQuestion = (q) => {
    handleDispatchMessage(q);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          className="relative w-full max-w-lg bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden flex flex-col h-[560px] max-h-[90vh]"
        >
          {/* Header */}
          <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-9 h-9 rounded-full bg-slate-900 flex items-center justify-center text-white font-semibold text-sm">
                  {listing.owner.name.charAt(0)}
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 border-2 border-white absolute -bottom-0.5 -right-0.5" />
              </div>

              <div>
                <h3 className="font-semibold text-sm text-slate-900 tracking-tight">
                  {listing.owner.name}
                </h3>
                <p className="text-xs text-slate-500 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                  <span>Verified Host · Replies {listing.owner.responseTime}</span>
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors duration-150 cursor-pointer"
              aria-label="Close chat"
            >
              <X className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
            </button>
          </div>

          {/* Spot info bar */}
          <div className="bg-slate-50 px-4 py-2 border-b border-slate-200 flex items-center justify-between text-xs">
            <div className="truncate max-w-[280px]">
              <span className="text-slate-500">Spot: </span>
              <strong className="text-slate-900 font-medium">{listing.title}</strong>
            </div>
            <span className="font-semibold text-slate-900 tabular-nums">₹{listing.hourlyPrice}/hr</span>
          </div>

          {/* Chat Messages Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC]">
            {chatHistory.map((msg) => {
              const isMe = msg.sender === "customer";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isMe
                        ? "bg-blue-700 text-white rounded-br-sm"
                        : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm"
                    }`}
                  >
                    {msg.text}
                  </div>
                  <span className="text-[11px] text-slate-400 mt-1 px-1 flex items-center gap-1">
                    {msg.timestamp}
                    {isMe && <CheckCheck className="w-3.5 h-3.5 text-blue-700" strokeWidth={1.75} />}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Quick Pre-booking Questions */}
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 overflow-x-auto whitespace-nowrap flex gap-1.5">
            {QUICK_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                onClick={() => handleQuickQuestion(q)}
                className="inline-block px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-medium transition-colors duration-150 flex-shrink-0 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input & Book Direct CTA */}
          <div className="p-3 bg-white border-t border-slate-200 space-y-2">
            {chatError && (
              <div className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {chatError}
              </div>
            )}
            <form onSubmit={handleSend} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={500}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  isAuthenticated && user
                    ? "Ask host about height clearance, gate, or access..."
                    : "Sign in to message host..."
                }
                className="flex-1 py-2 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700 transition-colors duration-150"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isSending}
                className="p-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded-lg transition-colors duration-150 cursor-pointer"
              >
                <Send className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  setBookingListing(listing);
                }}
                className="py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg transition-colors duration-150 flex-shrink-0 cursor-pointer"
              >
                Book Now
              </button>
            </form>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
