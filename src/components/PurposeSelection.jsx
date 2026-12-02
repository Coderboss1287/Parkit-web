import React from "react";
import { Building2, Car, ArrowRight, Check } from "lucide-react";
import { useApp } from "../context/AppContext";
import ParkitLogo from "./ParkitLogo";

export default function PurposeSelection() {
  const { user, changeMode } = useApp();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-8 lg:p-12">
      {/* Header */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 max-w-5xl mx-auto w-full pb-6 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 flex-shrink-0 flex items-center justify-center">
            <ParkitLogo className="w-full h-full object-contain" />
          </div>
          <span className="text-lg font-bold text-slate-900 tracking-tight">PARKIT</span>
        </div>

        <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600">
          <span>
            Signed in as <strong className="text-slate-900 font-medium">{user?.name || "User"}</strong>
            {user?.role && (
              <span className="ml-2 text-slate-500">
                ({user.role === "owner" ? "Space Owner" : "Driver"})
              </span>
            )}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto w-full my-auto py-10">
        <div className="text-center mb-10">
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Choose how you want to use PARKIT
          </h1>
          <p className="text-slate-600 text-sm max-w-xl mx-auto mt-2.5">
            Switch between finding parking and managing host listings anytime from the top navigation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Host Card */}
          <div
            onClick={() => changeMode("give_to_rent")}
            className="bg-white rounded-xl p-7 border border-slate-200 hover:border-slate-300 transition-colors duration-150 flex flex-col justify-between cursor-pointer"
          >
            <div>
              <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mb-5">
                <Building2 className="w-5 h-5" strokeWidth={1.75} />
              </div>

              <h2 className="text-xl font-bold text-slate-900 mb-2">
                List Your Parking Space
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-6">
                Rent out unused residential bays, private driveways, or commercial slots and track bookings directly.
              </p>

              <div className="space-y-2 mb-7 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                  <span>Set hourly, daily, or monthly pricing</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                  <span>Manage availability windows and blocked dates</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              <span>Open Host Dashboard</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>

          {/* Driver Card */}
          <div
            onClick={() => changeMode("rent_it")}
            className="bg-white rounded-xl p-7 border border-slate-200 hover:border-slate-300 transition-colors duration-150 flex flex-col justify-between cursor-pointer"
          >
            <div>
              <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center mb-5">
                <Car className="w-5 h-5" strokeWidth={1.75} />
              </div>

              <h2 className="text-xl font-bold text-slate-900 mb-2">
                Find & Reserve Parking
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-6">
                Search verified host bays and nearby public parking lots across Indian cities, landmarks, and PIN codes.
              </p>

              <div className="space-y-2 mb-7 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-blue-700 flex-shrink-0" strokeWidth={1.75} />
                  <span>Filter strictly within your target radius</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-blue-700 flex-shrink-0" strokeWidth={1.75} />
                  <span>Pre-booking host chat and instant gate pass</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              <span>Find Parking</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className="text-center mt-8">
          <button
            type="button"
            onClick={() => changeMode("landing")}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors duration-150 underline underline-offset-4 cursor-pointer"
          >
            Back to overview
          </button>
        </div>
      </main>

      <footer className="max-w-5xl mx-auto w-full pt-6 border-t border-slate-200 text-center text-xs text-slate-500">
        PARKIT © 2026
      </footer>
    </div>
  );
}
