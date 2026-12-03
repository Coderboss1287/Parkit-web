import React, { useState, useEffect, useRef } from "react";
import { AnimatePresence } from "framer-motion";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AppProvider, useApp } from "./context/AppContext";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import SvgPathTransition from "./components/SvgPathTransition";
import CinematicIntro from "./components/CinematicIntro";
import AuthModal from "./components/AuthModal";
import PurposeSelection from "./components/PurposeSelection";
import LandingPage from "./components/LandingPage";
import RentItDashboard from "./components/RentItDashboard";
import GiveToRentDashboard from "./components/GiveToRentDashboard";
import MyBookingsModal from "./components/MyBookingsModal";
import AddListingModal from "./components/AddListingModal";
import ParkitAIModal from "./components/ParkitAIModal";

function AppContent() {
  const {
    user,
    authLoading,
    activeMode,
    changeMode,
    isTransitioning,
    showAuthModal,
    setShowAuthModal,
    setAuthInitialMode,
    setAuthRedirectMode,
    showMyBookings,
    setShowMyBookings,
    showAddListing,
    setShowAddListing,
    showAIAssistant,
    setShowAIAssistant
  } = useApp();

  const { isPasswordRecovery } = useAuth();

  const chosenAuthModeRef = useRef("signup");
  const pendingModeRef = useRef(null);

  const [hasCompletedIntro, setHasCompletedIntro] = useState(() => {
    try {
      return sessionStorage.getItem("parkit_intro_done") === "true";
    } catch {
      return false;
    }
  });

  // Enforce mandatory sign-up / sign-in once authLoading settles and user is null
  useEffect(() => {
    if (isPasswordRecovery) {
      if (setAuthInitialMode) setAuthInitialMode("recovery");
      setShowAuthModal(true);
      return;
    }

    if (!authLoading && user && hasCompletedIntro && pendingModeRef.current) {
      const nextMode = pendingModeRef.current;
      pendingModeRef.current = null;
      changeMode(nextMode);
      return;
    }

    if (!authLoading && !user && hasCompletedIntro) {
      if (!showAuthModal) {
        if (setAuthInitialMode) setAuthInitialMode(chosenAuthModeRef.current || "signup");
        setShowAuthModal(true);
      }
    } else if (user && showAuthModal && !isPasswordRecovery) {
      setShowAuthModal(false);
    }
  }, [
    isPasswordRecovery,
    authLoading,
    user,
    hasCompletedIntro,
    showAuthModal,
    setAuthInitialMode,
    setShowAuthModal,
    changeMode
  ]);

  const handleCompleteIntro = (targetMode = "rent_it", preferredAuthMode = "signup") => {
    chosenAuthModeRef.current = preferredAuthMode;
    try {
      sessionStorage.setItem("parkit_intro_done", "true");
    } catch { }
    setHasCompletedIntro(true);

    if (setAuthRedirectMode) {
      setAuthRedirectMode(targetMode);
    }

    if (!authLoading) {
      if (!user) {
        if (setAuthInitialMode) setAuthInitialMode(preferredAuthMode);
        setShowAuthModal(true);
      } else {
        changeMode(targetMode);
      }
    } else {
      pendingModeRef.current = targetMode;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] relative selection:bg-[#1D4ED8] selection:text-white">
      {/* 1. Editorial Opening Page */}
      <AnimatePresence mode="wait">
        {!hasCompletedIntro && (
          <CinematicIntro key="opening-view" onComplete={handleCompleteIntro} />
        )}
      </AnimatePresence>

      {/* 2. Mode Transition Overlay */}
      <SvgPathTransition isActive={isTransitioning} />

      {/* 3. Global Navbar (shown on all pages except full-screen purpose select) */}
      {activeMode !== "purpose_select" && <Navbar />}

      {/* 4. Active Mode View Dispatcher */}
      <div className="flex-1">
        {activeMode === "purpose_select" && <PurposeSelection />}
        {activeMode === "landing" && <LandingPage />}
        {activeMode === "rent_it" && <RentItDashboard />}
        {activeMode === "give_to_rent" && <GiveToRentDashboard />}
      </div>

      {/* 5. Footer (shown on landing and dashboards) */}
      {activeMode !== "purpose_select" && <Footer />}

      {/* Global Shared Modals */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => {
          if (!user) return;
          setShowAuthModal(false);
        }}
      />

      <MyBookingsModal
        isOpen={showMyBookings}
        onClose={() => setShowMyBookings(false)}
      />

      <AddListingModal
        isOpen={showAddListing}
        onClose={() => setShowAddListing(false)}
      />

      <ParkitAIModal
        isOpen={showAIAssistant}
        onClose={() => setShowAIAssistant(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </AuthProvider>
  );
}
