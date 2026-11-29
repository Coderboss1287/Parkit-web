/**
 * PARKIT Dynamic Pricing & AI Suggestion Engine
 * Formula:
 * Suggested Price = Category Base Price + Location Adjustment + Facility Premium + Demand Adjustment
 */

export const BASE_CATEGORY_PRICES = {
  private: 30,
  residential: 40,
  office: 60,
  commercial: 80,
  mall: 100,
  hospital: 70,
  event: 100,
  other: 40
};

export const LOCATION_PREMIUMS = {
  "Colaba / Fort, South Mumbai": 35,
  "BKC (Bandra Kurla Complex), Mumbai": 30,
  "Lower Parel, Mumbai": 25,
  "Bandra West, Mumbai": 20,
  "Powai, Mumbai": 15,
  "Andheri West, Mumbai": 12,
  "Vashi Sector 17, Navi Mumbai": 10,
  "Vashi Railway Station, Navi Mumbai": 5,
  "CBD Belapur, Navi Mumbai": 5,
  "Naupada, Thane West": 10,
  "Ghodbunder Road, Thane": 5,
  "Panvel, Navi Mumbai": 5,
  "default": 10
};

/**
 * Computes dynamic location adjustment across all of India (Metro Tier 1, Tier 2, Tier 3 & Towns)
 */
export function getLocationPremium(locality = "") {
  if (!locality || typeof locality !== "string") return 10;

  // Direct match if available
  if (LOCATION_PREMIUMS[locality] !== undefined) {
    return LOCATION_PREMIUMS[locality];
  }

  const loc = locality.toLowerCase();

  // 1. Prime Business Districts & High-Density Commercial Corridors (+30 to +35)
  if (
    loc.includes("bkc") ||
    loc.includes("bandra") ||
    loc.includes("colaba") ||
    loc.includes("fort") ||
    loc.includes("lower parel") ||
    loc.includes("connaught place") ||
    loc.includes("cyber city") ||
    loc.includes("koramangala") ||
    loc.includes("indiranagar") ||
    loc.includes("whitefield") ||
    loc.includes("hitec city") ||
    loc.includes("gachibowli") ||
    loc.includes("salt lake") ||
    loc.includes("t. nagar") ||
    loc.includes("t nagar") ||
    loc.includes("nariman")
  ) {
    return 30;
  }

  // 2. Tier 1 Metros & Major Urban Agglomerations (+20 to +25)
  if (
    loc.includes("mumbai") ||
    loc.includes("delhi") ||
    loc.includes("bengaluru") ||
    loc.includes("bangalore") ||
    loc.includes("hyderabad") ||
    loc.includes("chennai") ||
    loc.includes("kolkata") ||
    loc.includes("pune") ||
    loc.includes("gurugram") ||
    loc.includes("gurgaon") ||
    loc.includes("noida") ||
    loc.includes("navi mumbai") ||
    loc.includes("thane") ||
    loc.includes("ahmedabad")
  ) {
    return 20;
  }

  // 3. Tier 2 State Capitals & Fast-Growing Urban Hubs (+15)
  if (
    loc.includes("jaipur") ||
    loc.includes("chandigarh") ||
    loc.includes("lucknow") ||
    loc.includes("indore") ||
    loc.includes("kochi") ||
    loc.includes("surat") ||
    loc.includes("bhopal") ||
    loc.includes("visakhapatnam") ||
    loc.includes("patna") ||
    loc.includes("vadodara") ||
    loc.includes("coimbatore") ||
    loc.includes("nagpur") ||
    loc.includes("nashik") ||
    loc.includes("bhubaneswar") ||
    loc.includes("varanasi") ||
    loc.includes("amritsar") ||
    loc.includes("agra") ||
    loc.includes("dehradun") ||
    loc.includes("guwahati") ||
    loc.includes("raipur") ||
    loc.includes("panaji") ||
    loc.includes("goa") ||
    loc.includes("ranchi") ||
    loc.includes("mysuru") ||
    loc.includes("mysore") ||
    loc.includes("thiruvananthapuram") ||
    loc.includes("trivandrum")
  ) {
    return 15;
  }

  // 4. Tier 3 Towns, Highways & Suburbs (+10)
  return 10;
}

export function calculateSuggestedPrice({
  category = "residential",
  locality = "default",
  isCovered = false,
  hasCCTV = false,
  hasSecurity = false,
  hasEVCharging = false,
  vehicleType = "four_wheeler",
  hourOfDay = new Date().getHours(),
  isWeekend = [0, 6].includes(new Date().getDay())
}) {
  // 1. Base Category Price
  const basePrice = BASE_CATEGORY_PRICES[category] || 40;

  // 2. Pan-India Location Adjustment
  const locationAdjustment = getLocationPremium(locality);

  // 3. Facility Premium
  let facilityPremium = 0;
  if (isCovered) facilityPremium += 10;
  if (hasCCTV) facilityPremium += 5;
  if (hasSecurity) facilityPremium += 10;
  if (hasEVCharging) facilityPremium += 20;

  // 4. Demand Adjustment (Peak morning 9-11 AM & evening 6-9 PM, weekends)
  let demandAdjustment = 0;
  const isPeakHour = (hourOfDay >= 9 && hourOfDay <= 11) || (hourOfDay >= 18 && hourOfDay <= 21);
  if (isPeakHour) demandAdjustment += 15;
  if (isWeekend) demandAdjustment += 10;

  // 5. Vehicle Type Adjustment
  let vehicleMultiplier = 1.0;
  if (vehicleType === "two_wheeler") vehicleMultiplier = 0.5;
  if (vehicleType === "suv") vehicleMultiplier = 1.2;
  if (vehicleType === "ev") vehicleMultiplier = 1.15;

  const rawTotal = (basePrice + locationAdjustment + facilityPremium + demandAdjustment) * vehicleMultiplier;
  const roundedPrice = Math.round(rawTotal / 5) * 5; // round to nearest ₹5

  return {
    basePrice,
    locationAdjustment,
    facilityPremium,
    demandAdjustment,
    vehicleMultiplier,
    isPeakHour,
    isWeekend,
    suggestedPrice: Math.max(20, roundedPrice),
    breakdown: [
      { label: `Base (${category.toUpperCase()})`, value: `₹${basePrice}` },
      { label: "Location Premium", value: `+₹${locationAdjustment}` },
      { label: "Amenities Premium", value: `+₹${facilityPremium}` },
      { label: "Demand Dynamic", value: `+₹${demandAdjustment}` },
    ]
  };
}

/**
 * Formats integer/decimal INR currency consistently (e.g., 1,250)
 */
export function formatInr(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "0";
  return Math.round(num).toLocaleString("en-IN");
}

/**
 * Calculates itemized rental breakdown in Indian Rupees (₹)
 * - 12% PARKIT platform/convenience fee
 * - 18% GST applied on platform fee (88% host payout)
 */
export function calculateRentalTotals(hourlyRate, durationHours = 2, rentalAmountOverride = null) {
  const effectiveHours = Math.max(0.5, Number(durationHours) || 1);
  const rentalAmount =
    rentalAmountOverride !== null && Number.isFinite(Number(rentalAmountOverride))
      ? Math.round(Number(rentalAmountOverride))
      : Math.round(hourlyRate * effectiveHours);
  const platformFee = Math.round(rentalAmount * 0.12);
  const gstAmount = platformFee > 0 ? Math.max(1, Math.round(platformFee * 0.18)) : 0;
  const totalPayable = rentalAmount + platformFee + gstAmount;
  const ownerEarnings = rentalAmount - platformFee;

  return {
    durationHours: effectiveHours,
    hourlyRate,
    rentalAmount,
    platformFee,
    gstAmount,
    totalPayable,
    ownerEarnings,
    currency: "₹"
  };
}
