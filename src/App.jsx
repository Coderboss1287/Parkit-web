import React, { useState, useEffect } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AppProvider, useApp } from "./context/AppContext";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import SvgPathTransition from "./components/SvgPathTransition";
import DoubleStairsPreloader from "./components/DoubleStairsPreloader";
import AuthModal from "./components/AuthModal";
import PurposeSelection from "./components/PurposeSelection";
import LandingPage from "./components/LandingPage";
import RentItDashboard from "./components/RentItDashboard";
import GiveToRentDashboard from "./components/GiveToRentDashboard";
import MyBookingsModal from "./components/MyBookingsModal";
import AddListingModal from "./components/AddListingModal";
import ParkitAIModal from "./components/ParkitAIModal";

function AppContent({ isPreloading }) {
  const {
    user,
    authLoading,
    activeMode,
    isTransitioning,
    showAuthModal,
    setShowAuthModal,
    setAuthInitialMode,
    showMyBookings,
    setShowMyBookings,
    showAddListing,
    setShowAddListing,
    showAIAssistant,
    setShowAIAssistant
  } = useApp();

  const { isPasswordRecovery } = useAuth();

  // Enforce mandatory sign-up / sign-in once preloader and authLoading settle and user is null
  useEffect(() => {
    if (isPasswordRecovery) {
      if (setAuthInitialMode) setAuthInitialMode("recovery");
      setShowAuthModal(true);
      return;
    }

    if (!authLoading && !user && !isPreloading) {
      if (!showAuthModal) {
        if (setAuthInitialMode) setAuthInitialMode("signup");
        setShowAuthModal(true);
      }
    } else if (user && showAuthModal && !isPasswordRecovery) {
      setShowAuthModal(false);
    }
  }, [
    isPasswordRecovery,
    authLoading,
    user,
    isPreloading,
    showAuthModal,
    setAuthInitialMode,
    setShowAuthModal
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] relative selection:bg-[#1D4ED8] selection:text-white">
      {/* 1. Mode Transition Overlay */}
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
  const [isPreloading, setIsPreloading] = useState(true);

  return (
    <>
      {isPreloading && (
        <DoubleStairsPreloader onComplete={() => setIsPreloading(false)} />
      )}
      <AuthProvider>
        <AppProvider>
          <AppContent isPreloading={isPreloading} />
        </AppProvider>
      </AuthProvider>
    </>
  );
}
