import React, { useState, useEffect } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AppProvider, useApp } from "./context/AppContext";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import SvgPathTransition from "./components/SvgPathTransition";
import OpeningIntro from "./components/OpeningIntro";
import DoubleStairsPreloader from "./components/DoubleStairsPreloader";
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
    setActiveMode,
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
  const [entryStage, setEntryStage] = useState("intro"); // 'intro' | 'auth' | 'site'
  const [isPreloading, setIsPreloading] = useState(false);

  useEffect(() => {
    if (isPasswordRecovery) {
      if (setAuthInitialMode) setAuthInitialMode("recovery");
      setEntryStage("site");
      setShowAuthModal(true);
      return;
    }

    if (entryStage === "auth" && !authLoading && user) {
      setShowAuthModal(false);
      setIsPreloading(true);
      setEntryStage("site");
      return;
    }

    if (entryStage === "site" && user && showAuthModal && !isPasswordRecovery) {
      setShowAuthModal(false);
    }
  }, [
    isPasswordRecovery,
    entryStage,
    authLoading,
    user,
    showAuthModal,
    setAuthInitialMode,
    setShowAuthModal
  ]);

  const handleIntroContinue = () => {
    if (!authLoading && user) {
      setIsPreloading(true);
      setEntryStage("site");
      return;
    }

    if (setAuthRedirectMode) setAuthRedirectMode("landing");
    if (setAuthInitialMode) setAuthInitialMode("login");
    setShowAuthModal(true);
    setEntryStage("auth");
  };

  const handleIntroListSpace = () => {
    if (!authLoading && user) {
      setActiveMode("give_to_rent");
      setIsPreloading(true);
      setEntryStage("site");
      return;
    }

    if (setAuthRedirectMode) setAuthRedirectMode("give_to_rent");
    if (setAuthInitialMode) setAuthInitialMode("signup");
    setShowAuthModal(true);
    setEntryStage("auth");
  };

  const handleSkipToExplore = () => {
    setShowAuthModal(false);
    setIsPreloading(true);
    setEntryStage("site");
  };

  // Stage 1: Staggered Typographic Opening Intro
  if (entryStage === "intro") {
    return (
      <OpeningIntro
        isAuthenticated={!!user}
        isAuthLoading={authLoading}
        onContinue={handleIntroContinue}
        onListSpace={handleIntroListSpace}
        onSkipToExplore={handleSkipToExplore}
      />
    );
  }

  // Stage 2: Native Tabbed Sign In / Create Account Gate
  if (entryStage === "auth") {
    return (
      <AuthModal
        isOpen={true}
        standalone={true}
        onBack={() => {
          setShowAuthModal(false);
          setEntryStage("intro");
        }}
        onClose={() => {
          setShowAuthModal(false);
          setEntryStage("intro");
        }}
      />
    );
  }

  // Stage 3: Double Stairs Preloader Reveal + Main Application
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] relative selection:bg-[#1D4ED8] selection:text-white">
      {isPreloading && (
        <DoubleStairsPreloader onComplete={() => setIsPreloading(false)} />
      )}

      {/* Mode Transition Overlay */}
      <SvgPathTransition isActive={isTransitioning} />

      {/* Global Navbar (shown on all pages except full-screen purpose select) */}
      {activeMode !== "purpose_select" && <Navbar />}

      {/* Active Mode View Dispatcher */}
      <div className="flex-1">
        {activeMode === "purpose_select" && <PurposeSelection />}
        {activeMode === "landing" && <LandingPage />}
        {activeMode === "rent_it" && <RentItDashboard />}
        {activeMode === "give_to_rent" && <GiveToRentDashboard />}
      </div>

      {/* Footer (shown on landing and dashboards) */}
      {activeMode !== "purpose_select" && <Footer />}

      {/* Global Shared Modals */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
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
