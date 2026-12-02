import React from "react";
import {
  Radar,
  Play,
  Square,
  PlusCircle,
  CheckCircle2,
  Layers
} from "lucide-react";

export default function SpatialRadar({
  isSearching,
  currentZone,
  currentRing,
  maxRadiusMeters,
  onMaxRadiusChange,
  onStartSearch,
  onStopSearch,
  onExpandZones,
  onExpandRings,
  foundCount
}) {
  const activeZone = currentZone ?? currentRing ?? 0;
  const handleExpand = onExpandZones || onExpandRings;

  return (
    <div className="bg-white rounded-xl p-5 border border-slate-200 relative overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
            <Radar className={`w-4 h-4 ${isSearching ? "animate-spin text-blue-700" : ""}`} strokeWidth={1.75} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Proximity Area Scanner
            </h3>
            <p className="text-xs text-slate-500">
              Scan nearby neighborhoods by radius
            </p>
          </div>
        </div>

        {/* Max Radius Selector */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600">
          {[500, 1000, 2000].map((radius) => (
            <button
              key={radius}
              onClick={() => onMaxRadiusChange(radius)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer tabular-nums ${
                maxRadiusMeters === radius
                  ? "bg-white text-slate-900 shadow-sm"
                  : "hover:text-slate-900"
              }`}
            >
              {radius < 1000 ? `${radius}m` : `${radius / 1000}km`}
            </button>
          ))}
        </div>
      </div>

      {/* Live Search Status & Zone Scan */}
      <div className="py-4">
        {isSearching ? (
          <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg p-3.5">
            <div className="flex items-center gap-3">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-700 flex-shrink-0" />
              <div>
                <p className="text-xs font-semibold text-blue-900">
                  Searching nearby parking · Zone {activeZone}
                </p>
                <p className="text-xs text-slate-600">
                  Checking availability against vehicle type and schedule
                </p>
              </div>
            </div>
            <button
              onClick={onStopSearch}
              className="px-3 py-1.5 bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium rounded-lg transition-colors duration-150 flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Stop</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  {foundCount > 0
                    ? `Found ${foundCount} verified parking spot${foundCount === 1 ? "" : "s"} nearby`
                    : "Ready for area scan"}
                </p>
                <p className="text-xs text-slate-500">
                  {foundCount > 0
                    ? "Select any map pin or card to inspect details"
                    : "Discover nearby spaces around your selected location"}
                </p>
              </div>
            </div>

            <button
              onClick={onStartSearch}
              className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg transition-colors duration-150 flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white" strokeWidth={1.75} />
              <span>Scan Area</span>
            </button>
          </div>
        )}

        {/* Proximity Zone Expansion Indicators */}
        <div className="grid grid-cols-4 gap-2 mt-3">
          {[0, 1, 2, 3].map((zoneNum) => {
            const cellCount = zoneNum === 0 ? 1 : zoneNum * 6;
            const isCompleted = activeZone > zoneNum;
            const isCurrent = isSearching && activeZone === zoneNum;

            return (
              <div
                key={zoneNum}
                className={`p-2.5 rounded-lg border text-center transition-colors duration-150 ${
                  isCurrent
                    ? "bg-blue-50 border-blue-700"
                    : isCompleted
                    ? "bg-emerald-50 border-emerald-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-medium mb-1">
                  <span
                    className={
                      isCurrent
                        ? "text-blue-700"
                        : isCompleted
                        ? "text-emerald-700"
                        : "text-slate-500"
                    }
                  >
                    Zone {zoneNum}
                  </span>
                  <span className="text-slate-400 tabular-nums">{cellCount}</span>
                </div>
                <div className="text-xs font-medium">
                  {isCurrent && <span className="text-blue-700">Scanning...</span>}
                  {isCompleted && <span className="text-emerald-700">Done</span>}
                  {!isCurrent && !isCompleted && <span className="text-slate-400">Idle</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Show More Nearby Parking */}
      <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
        <span className="text-slate-500 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
          <span>Step radius: <strong className="text-slate-900 font-medium">50m</strong></span>
        </span>

        <button
          onClick={handleExpand}
          className="text-xs font-medium text-blue-700 hover:text-blue-800 flex items-center gap-1 transition-colors duration-150 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" strokeWidth={1.75} />
          <span>Expand Search Area</span>
        </button>
      </div>
    </div>
  );
}
