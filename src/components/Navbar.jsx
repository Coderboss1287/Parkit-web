import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import ParkitLogo from "./ParkitLogo";
import {
  Car,
  Building2,
  Calendar,
  LogOut,
  Plus,
  Menu,
  X,
  Compass,
  Repeat,
  MessageSquare
} from "lucide-react";

export default function Navbar() {
  const {
    user,
    isAuthenticated,
    activeMode,
    changeMode,
    setShowAuthModal,
    setAuthInitialMode,
    setAuthRedirectMode,
    logout,
    setShowMyBookings,
    setShowAddListing,
    setShowAIAssistant,
    bookings
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  const activeBookingsCount =
    isAuthenticated && user
      ? bookings.filter(
          (b) =>
            b.status === "confirmed" &&
            ((user.id && b.userId === user.id) ||
              (user.email && b.userEmail?.toLowerCase() === user.email.toLowerCase()))
        ).length
      : 0;

  const handleSwitchMode = () => {
    if (activeMode === "rent_it") {
      changeMode("give_to_rent");
    } else if (activeMode === "give_to_rent") {
      changeMode("rent_it");
    } else {
      changeMode("purpose_select");
    }
  };

  return (
    <nav className="sticky top-0 z-40 h-16 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full">
        <div className="flex items-center justify-between h-full">
          {/* Left: Clean Wordmark & Logo */}
          <button
            type="button"
            onClick={() => changeMode("landing")}
            className="flex items-center gap-2.5 cursor-pointer text-left focus:outline-none"
          >
            <div className="w-8 h-8 flex-shrink-0 flex items-center justify-center">
              <ParkitLogo className="w-full h-full object-contain" />
            </div>
            <span className="text-lg font-bold text-slate-900 tracking-tight">
              PARKIT
            </span>
          </button>

          {/* Center: Clean Segmented Mode Toggle */}
          <div className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => changeMode("landing")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 flex items-center gap-1.5 cursor-pointer ${
                activeMode === "landing"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Compass className="w-4 h-4" strokeWidth={1.75} />
              <span>Explore</span>
            </button>

            <button
              type="button"
              onClick={() => changeMode("rent_it")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 flex items-center gap-1.5 cursor-pointer ${
                activeMode === "rent_it"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Car className="w-4 h-4" strokeWidth={1.75} />
              <span>Find Parking</span>
            </button>

            <button
              type="button"
              onClick={() => changeMode("give_to_rent")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 flex items-center gap-1.5 cursor-pointer ${
                activeMode === "give_to_rent"
                  ? "bg-white text-emerald-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Building2 className="w-4 h-4" strokeWidth={1.75} />
              <span>List Your Space</span>
            </button>
          </div>

          {/* Right Action Controls */}
          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAIAssistant(true)}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 hover:text-slate-900 text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
              title="Open PARKIT Assistant"
            >
              <MessageSquare className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
              <span>PARKIT Assistant</span>
            </button>

            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMyBookings(true)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                >
                  <Calendar className="w-4 h-4 text-slate-500" strokeWidth={1.75} />
                  <span>My Bookings</span>
                  {activeBookingsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-900 text-[11px] font-semibold">
                      {activeBookingsCount}
                    </span>
                  )}
                </button>

                {activeMode === "give_to_rent" && (
                  <button
                    type="button"
                    onClick={() => setShowAddListing(true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.75} />
                    <span>Add Space</span>
                  </button>
                )}

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                    className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 transition-colors duration-150 text-xs font-medium text-slate-800 cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-md bg-slate-900 text-white flex items-center justify-center text-[11px] font-semibold">
                      {user?.name?.charAt(0) || "U"}
                    </div>
                    <span className="max-w-[96px] truncate">{user?.name?.split(" ")[0]}</span>
                  </button>

                  {profileDropdownOpen && (
                    <div className="absolute right-0 mt-1.5 w-52 bg-white rounded-lg shadow-sm border border-slate-200 py-1.5 z-50">
                      <div className="px-3.5 py-2 border-b border-slate-100">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 truncate">{user?.name}</p>
                          {user?.role && (
                            <span className="text-[11px] font-medium text-slate-500 flex-shrink-0">
                              {user.role === "owner" ? "Owner" : "Driver"}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          setShowMyBookings(true);
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                      >
                        <Calendar className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                        <span>My Bookings</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          handleSwitchMode();
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                      >
                        <Repeat className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
                        <span>Switch Workspace</span>
                      </button>

                      <div className="border-t border-slate-100 my-1" />

                      <button
                        type="button"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          logout();
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" strokeWidth={1.75} />
                        <span>Log Out</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthRedirectMode(activeMode);
                    if (setAuthInitialMode) setAuthInitialMode("login");
                    setShowAuthModal(true);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors duration-150 cursor-pointer"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthRedirectMode(activeMode);
                    if (setAuthInitialMode) setAuthInitialMode("signup");
                    setShowAuthModal(true);
                  }}
                  className="px-3.5 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors duration-150 cursor-pointer"
                >
                  Sign up
                </button>
              </div>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAIAssistant(true)}
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700"
              aria-label="Open PARKIT Assistant"
            >
              <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Menu className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white border-b border-slate-200 px-4 pt-3 pb-5 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                changeMode("rent_it");
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 bg-blue-700 text-white font-medium text-xs rounded-lg flex items-center justify-center gap-1.5"
            >
              <Car className="w-4 h-4" strokeWidth={1.75} />
              <span>Find Parking</span>
            </button>
            <button
              type="button"
              onClick={() => {
                changeMode("give_to_rent");
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 bg-emerald-700 text-white font-medium text-xs rounded-lg flex items-center justify-center gap-1.5"
            >
              <Building2 className="w-4 h-4" strokeWidth={1.75} />
              <span>List Your Space</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
            <button
              type="button"
              onClick={() => {
                changeMode("purpose_select");
                setMobileMenuOpen(false);
              }}
              className="w-full text-left py-2.5 text-xs font-medium text-slate-700 flex items-center gap-2"
            >
              <Repeat className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
              <span>Switch Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMyBookings(true);
                setMobileMenuOpen(false);
              }}
              className="w-full text-left py-2.5 text-xs font-medium text-slate-700 flex items-center gap-2"
            >
              <Calendar className="w-4 h-4 text-slate-400" strokeWidth={1.75} />
              <span>My Bookings ({activeBookingsCount})</span>
            </button>
          </div>

          {isAuthenticated ? (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500">Signed in as {user?.name}</span>
              <button
                type="button"
                onClick={() => {
                  logout();
                  setMobileMenuOpen(false);
                }}
                className="text-xs text-rose-700 font-medium"
              >
                Log Out
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAuthRedirectMode(activeMode);
                  if (setAuthInitialMode) setAuthInitialMode("login");
                  setShowAuthModal(true);
                  setMobileMenuOpen(false);
                }}
                className="py-2 bg-white border border-slate-200 text-slate-800 font-medium text-xs rounded-lg"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthRedirectMode(activeMode);
                  if (setAuthInitialMode) setAuthInitialMode("signup");
                  setShowAuthModal(true);
                  setMobileMenuOpen(false);
                }}
                className="py-2 bg-blue-700 text-white font-medium text-xs rounded-lg"
              >
                Sign up
              </button>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
