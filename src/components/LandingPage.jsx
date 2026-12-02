import React, { useState } from "react";
import {
  Search,
  MapPin,
  Calendar,
  Clock,
  Car,
  Building2,
  ArrowRight,
  ChevronDown,
  Check
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { PARKING_CATEGORIES, MAJOR_INDIAN_HUBS } from "../data/categories";

const FAQ_ITEMS = [
  {
    q: "How does PARKIT find nearby parking?",
    a: "Enter any Indian city, locality, landmark, or 6-digit PIN code, or use your current location. PARKIT filters verified host bays and nearby public parking lots strictly within your chosen search radius."
  },
  {
    q: "Can I contact the parking host before booking?",
    a: "Yes. Every host listing includes pre-booking chat and masked phone calling so you can verify gate clearance, vehicle fit, and access hours prior to confirming."
  },
  {
    q: "How do host payouts work?",
    a: "PARKIT retains a 12% service fee covering support and payment processing. Hosts receive the remaining 88% after check-in."
  },
  {
    q: "How are double-bookings prevented?",
    a: "Once a reservation is confirmed for a time window, overlapping requests for that slot are blocked automatically."
  },
  {
    q: "Can I cancel a reservation?",
    a: "Yes. Active reservations can be cancelled before their start time directly from My Bookings."
  }
];

export default function LandingPage() {
  const { changeMode, selectSearchLocation } = useApp();

  const [locality, setLocality] = useState("Mumbai, Maharashtra");
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("13:00");
  const [openFaq, setOpenFaq] = useState(0);

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const chosen = MAJOR_INDIAN_HUBS.find((h) => h.name === locality);
    if (chosen && selectSearchLocation) {
      selectSearchLocation({
        lat: chosen.lat,
        lng: chosen.lng,
        label: chosen.name,
        isLiveLocation: false
      });
    }
    changeMode("rent_it");
  };

  return (
    <div className="min-h-screen bg-slate-50 overflow-x-hidden">
      {/* 1. HERO SECTION */}
      <section className="bg-white border-b border-slate-200 py-12 sm:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-10">
            <h1 className="text-3xl sm:text-5xl font-bold text-slate-900 tracking-tight leading-tight">
              Find and reserve verified parking across India.
            </h1>

            <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed">
              Search real-time availability from local hosts and public parking lots.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 mt-7">
              <button
                type="button"
                onClick={() => changeMode("rent_it")}
                className="px-6 py-3 bg-blue-700 hover:bg-blue-800 text-white font-medium text-sm rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Car className="w-4 h-4" strokeWidth={1.75} />
                <span>Find Parking</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => changeMode("give_to_rent")}
                className="px-6 py-3 bg-white hover:bg-slate-50 text-slate-900 font-medium text-sm rounded-lg border border-slate-300 transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
                <span>List Your Space</span>
              </button>
            </div>
          </div>

          {/* Location & Time Search Bar */}
          <div className="max-w-4xl mx-auto bg-slate-50 rounded-xl p-4 sm:p-5 border border-slate-200">
            <form onSubmit={handleHeroSearch} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
                  <span>City or Hub</span>
                </label>
                <select
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                >
                  {MAJOR_INDIAN_HUBS.map((loc) => (
                    <option key={loc.name} value={loc.name}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
                  <span>Date</span>
                </label>
                <input
                  type="date"
                  value={date}
                  min={new Date().toISOString().split("T")[0]}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
                  <span>Hours</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="flex-1 min-w-0 px-2 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                  <span className="text-slate-400 text-xs">–</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="flex-1 min-w-0 px-2 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-medium text-xs sm:text-sm rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Search className="w-4 h-4" strokeWidth={1.75} />
                  <span>Search Parking</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* 2. PARKING CATEGORIES */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Parking Categories
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Browse residential driveways, corporate basements, commercial towers, and public lots.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PARKING_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => changeMode("rent_it")}
              className="text-left bg-white rounded-xl p-5 border border-slate-200 hover:border-slate-300 transition-colors duration-150 cursor-pointer flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <Building2 className="w-5 h-5 text-slate-700" strokeWidth={1.75} />
                  <span className="text-xs font-semibold text-blue-700">
                    From ₹{cat.baseHourlyPrice}/hr
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors duration-150">
                  {cat.name}
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {cat.description}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-medium text-slate-500 group-hover:text-slate-900">
                <span>Browse category</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. HOW IT WORKS */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto">
          <div className="mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              How PARKIT Works
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Built for both drivers looking for guaranteed parking and hosts monetizing unused bays.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-14">
            {/* For Drivers */}
            <div>
              <div className="flex items-center gap-2 pb-4 border-b border-slate-200">
                <Car className="w-5 h-5 text-blue-700" strokeWidth={1.75} />
                <h3 className="text-lg font-semibold text-slate-900">For Drivers</h3>
              </div>

              <div className="divide-y divide-slate-200">
                <div className="py-4 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold flex-shrink-0 mt-0.5">
                    1
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Search by city, landmark, or PIN</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Enter any location across India or detect your current position to inspect verified spaces nearby.
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold flex-shrink-0 mt-0.5">
                    2
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Confirm clearance with the host</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Message or call the space owner directly to confirm vehicle size and entry instructions before booking.
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold flex-shrink-0 mt-0.5">
                    3
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Arrive with your gate pass</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Receive an instant 4-digit gate verification PIN and booking receipt in your account.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* For Space Owners */}
            <div>
              <div className="flex items-center gap-2 pb-4 border-b border-slate-200">
                <Building2 className="w-5 h-5 text-emerald-700" strokeWidth={1.75} />
                <h3 className="text-lg font-semibold text-slate-900">For Space Owners</h3>
              </div>

              <div className="divide-y divide-slate-200">
                <div className="py-4 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold flex-shrink-0 mt-0.5">
                    1
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Publish your unused bay</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Pin your entrance on the map, add vehicle clearances, and specify security or EV amenities.
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold flex-shrink-0 mt-0.5">
                    2
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Set rates and availability</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Use hourly pricing recommendations based on locality and block specific dates whenever you need the bay.
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold flex-shrink-0 mt-0.5">
                    3
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Track bookings and payouts</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Keep 88% of booking revenue with automated tracking across your active spaces.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. BENEFITS & HOST CTA */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Predictable parking without circling the block.
            </h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Reserve off-street bays in residential societies, office complexes, and commercial hubs at transparent hourly rates.
            </p>

            <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
              <div className="py-3.5 flex items-center gap-3">
                <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                <span className="text-xs sm:text-sm text-slate-700">
                  Reserved off-street bays with verified access windows
                </span>
              </div>
              <div className="py-3.5 flex items-center gap-3">
                <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                <span className="text-xs sm:text-sm text-slate-700">
                  Transparent hourly, daily, and monthly rates in INR
                </span>
              </div>
              <div className="py-3.5 flex items-center gap-3">
                <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                <span className="text-xs sm:text-sm text-slate-700">
                  Direct host communication and instant gate verification PIN
                </span>
              </div>
            </div>
          </div>

          {/* Host CTA Box */}
          <div className="bg-slate-900 text-white rounded-xl p-8 border border-slate-800">
            <h3 className="text-2xl font-bold tracking-tight">
              Earn up to ₹25,000/month from your empty bay.
            </h3>
            <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
              List a residential parking slot during work hours or an office space on weekends with full control over access and schedule.
            </p>

            <div className="mt-6">
              <button
                type="button"
                onClick={() => changeMode("give_to_rent")}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-sm rounded-lg transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Start Listing</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FAQ */}
      <section className="py-14 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto">
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-200">
          {FAQ_ITEMS.map((faq, idx) => (
            <div key={idx}>
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                className="w-full text-left px-5 py-4 text-sm font-medium text-slate-900 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors duration-150 cursor-pointer"
              >
                <span>{faq.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 flex-shrink-0 transition-transform duration-150 ${
                    openFaq === idx ? "rotate-180 text-slate-900" : ""
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              {openFaq === idx && (
                <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {faq.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
