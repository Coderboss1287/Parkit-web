import React, { useState, useEffect } from "react";
import { X, Shield, FileText, Lock, AlertTriangle } from "lucide-react";
import { LEGAL_CONFIG, hasConfiguredDmcaAgent } from "../utils/legalConfig";

const TABS = [
  { id: "privacy", label: "Privacy", icon: Lock },
  { id: "terms", label: "Terms & Cancellation", icon: FileText },
  { id: "security", label: "Security", icon: Shield },
  { id: "dmca", label: "DMCA / Copyright", icon: AlertTriangle }
];

export default function LegalModal({ isOpen, initialTab = "privacy", onClose }) {
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const dmcaReady = hasConfiguredDmcaAgent();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden my-auto max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {LEGAL_CONFIG.entityName} — Legal &amp; Compliance
            </h2>
            <p className="text-xs text-slate-500">
              Privacy disclosures, reservation terms, security practices, and copyright notices
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close legal disclosures"
          >
            <X className="w-4 h-4 text-slate-600" strokeWidth={1.75} />
          </button>
        </div>

        <div className="px-6 pt-3 border-b border-slate-200 flex flex-wrap gap-2 bg-slate-50">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 text-xs font-medium rounded-t-lg border border-b-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selected
                    ? "bg-white text-blue-700 border-slate-200"
                    : "bg-transparent text-slate-600 border-transparent hover:text-slate-900"
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-700 leading-relaxed">
          {activeTab === "privacy" && (
            <>
              <h3 className="text-sm font-semibold text-slate-900">Privacy &amp; Data Practices</h3>
              <p>
                <strong>Minimum Age / COPPA:</strong> PARKIT does not knowingly collect personal information from children under {LEGAL_CONFIG.minimumSignupAge} years of age. All email registrations require date-of-birth eligibility verification before any account data is submitted or stored.
              </p>
              <p>
                <strong>Zero Third-Party Font Telemetry or Session Replay:</strong> All application fonts are self-hosted from this origin, and PARKIT does not load session-replay recording SDKs or third-party advertising trackers.
              </p>
              <p>
                <strong>Location &amp; Contact Privacy:</strong> Host phone numbers in public parking listings are masked prior to public storage/display. Full reservation and Gate PIN details are accessible only to the booking user or via server-verified host RPCs without exposing raw PINs to hosts.
              </p>
              <p>
                <strong>Privacy Inquiries:</strong>{" "}
                {LEGAL_CONFIG.privacyEmail || "Configure VITE_LEGAL_PRIVACY_EMAIL before production launch."}
                {LEGAL_CONFIG.physicalAddress ? ` · ${LEGAL_CONFIG.physicalAddress}` : ""}
              </p>
            </>
          )}

          {activeTab === "terms" && (
            <>
              <h3 className="text-sm font-semibold text-slate-900">Reservation Terms &amp; Cancellation</h3>
              <p>
                <strong>No Automatic Renewals:</strong> Hourly, Day, and Monthly Pass bookings are one-time fixed-term reservations. Choosing a Monthly Pass covers a fixed 30-day term and does <strong>not</strong> auto-renew or enroll you in recurring charges.
              </p>
              <p>
                <strong>How to Cancel:</strong> Active bookings can be cancelled prior to gate check-in by opening{" "}
                <strong>My Bookings</strong> in the top navigation bar and selecting <strong>Cancel Booking</strong>. Bookings already marked as checked in cannot be cancelled retroactively.
              </p>
              <p>
                <strong>Host &amp; Driver Eligibility:</strong> Account holders must meet minimum age requirements ({LEGAL_CONFIG.minimumSignupAge}+ under COPPA and applicable local driving/contract law for vehicle operation or space hosting).
              </p>
            </>
          )}

          {activeTab === "security" && (
            <>
              <h3 className="text-sm font-semibold text-slate-900">Security Controls</h3>
              <p>
                Authentication and data access are enforced via Supabase Row Level Security (RLS), non-recursive admin checks, immutable listing/booking integrity triggers, and cryptographically random 4-digit Gate PINs verified server-side with attempt limits.
              </p>
              <p>
                Backend map proxy endpoints enforce API-key authentication, rate limiting, strict Content-Security-Policy headers, and sanitized upstream error handling.
              </p>
            </>
          )}

          {activeTab === "dmca" && (
            <>
              <h3 className="text-sm font-semibold text-slate-900">DMCA &amp; Copyright Takedown Notice (17 U.S.C. § 512)</h3>
              {!dmcaReady && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                  <strong>Action Required Before Public Launch:</strong> Register a Designated Agent with the U.S. Copyright Office at{" "}
                  <span className="font-mono">https://dmca.copyright.gov</span> and configure{" "}
                  <span className="font-mono">VITE_DMCA_AGENT_NAME</span>,{" "}
                  <span className="font-mono">VITE_DMCA_AGENT_EMAIL</span>,{" "}
                  <span className="font-mono">VITE_LEGAL_PHYSICAL_ADDRESS</span>, and{" "}
                  <span className="font-mono">VITE_DMCA_REGISTRATION_NUMBER</span> in your environment.
                </div>
              )}
              <p>
                PARKIT respects intellectual property rights. If you believe user-submitted parking listing text or imagery infringes your copyright, please submit a written notification containing: (1) physical/electronic signature of the copyright owner or authorized agent, (2) identification of the copyrighted work, (3) URL or listing ID of the allegedly infringing material, (4) your contact information, (5) a good-faith statement of unauthorized use, and (6) a statement under penalty of perjury that the notice is accurate.
              </p>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p><strong>Organization:</strong> {LEGAL_CONFIG.entityName}</p>
                <p><strong>Designated Agent:</strong> {LEGAL_CONFIG.dmcaAgentName || "Not yet configured"}</p>
                <p><strong>Email:</strong> {LEGAL_CONFIG.dmcaAgentEmail || "Not yet configured"}</p>
                <p><strong>Phone:</strong> {LEGAL_CONFIG.dmcaAgentPhone || "Not yet configured"}</p>
                <p><strong>Physical Address:</strong> {LEGAL_CONFIG.physicalAddress || "Not yet configured"}</p>
                {LEGAL_CONFIG.dmcaRegistrationNumber && (
                  <p><strong>USCO Registration ID:</strong> {LEGAL_CONFIG.dmcaRegistrationNumber}</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
