export const PARKING_CATEGORIES = [
  {
    id: "private",
    name: "Private Parking",
    shortName: "Private",
    baseHourlyPrice: 30,
    icon: "Home",
    description: "Independent bungalow driveways, private villas, and dedicated personal spaces.",
    badgeColor: "bg-blue-100 text-blue-800 border-blue-200"
  },
  {
    id: "residential",
    name: "Residential / Society Parking",
    shortName: "Residential",
    baseHourlyPrice: 40,
    icon: "Building2",
    description: "Secure visitor bays and vacant resident spots in gated housing societies.",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200"
  },
  {
    id: "office",
    name: "Office Parking",
    shortName: "Office",
    baseHourlyPrice: 60,
    icon: "Briefcase",
    description: "Executive basement spots and tech park parking available on weekdays/weekends.",
    badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200"
  },
  {
    id: "commercial",
    name: "Commercial Building Parking",
    shortName: "Commercial",
    baseHourlyPrice: 80,
    icon: "Building",
    description: "Multi-level parking towers in commercial business hubs with dedicated security.",
    badgeColor: "bg-purple-100 text-purple-800 border-purple-200"
  },
  {
    id: "mall",
    name: "Mall / Shopping Complex Parking",
    shortName: "Mall / Shopping",
    baseHourlyPrice: 100,
    icon: "ShoppingBag",
    description: "Prime covered parking near premier shopping centres and retail malls.",
    badgeColor: "bg-amber-100 text-amber-800 border-amber-200"
  },
  {
    id: "hospital",
    name: "Hospital Parking",
    shortName: "Hospital",
    baseHourlyPrice: 70,
    icon: "HeartPulse",
    description: "Priority reserved spaces in and adjacent to major medical centres.",
    badgeColor: "bg-rose-100 text-rose-800 border-rose-200"
  },
  {
    id: "event",
    name: "Event Parking",
    shortName: "Event",
    baseHourlyPrice: 100,
    icon: "Ticket",
    description: "Managed parking near stadiums, concert grounds, and convention centres.",
    badgeColor: "bg-orange-100 text-orange-800 border-orange-200"
  },
  {
    id: "other",
    name: "Other Parking",
    shortName: "Other",
    baseHourlyPrice: 40,
    icon: "Compass",
    description: "Open secured transit plots, transit station lots, and community spaces.",
    badgeColor: "bg-slate-100 text-slate-800 border-slate-200"
  }
];

export const VEHICLE_TYPES = [
  { id: "four_wheeler", label: "Car / Hatchback / Sedan", icon: "Car", multiplier: 1.0 },
  { id: "suv", label: "SUV / Large Car", icon: "Truck", multiplier: 1.25 },
  { id: "two_wheeler", label: "Two Wheeler / Bike", icon: "Bike", multiplier: 0.45 },
  { id: "ev", label: "Electric Vehicle (EV)", icon: "Zap", multiplier: 1.15 }
];

export const LOCALITIES_MUMBAI = [
  { name: "All Localities (Mumbai)", lat: 19.0760, lng: 72.8777, zoom: 11 },
  { name: "Bandra West, Mumbai", lat: 19.0596, lng: 72.8295, zoom: 14 },
  { name: "BKC (Bandra Kurla Complex), Mumbai", lat: 19.0657, lng: 72.8687, zoom: 14 },
  { name: "Lower Parel, Mumbai", lat: 18.9953, lng: 72.8304, zoom: 14 },
  { name: "Colaba / Fort, South Mumbai", lat: 18.9220, lng: 72.8347, zoom: 14 },
  { name: "Andheri West, Mumbai", lat: 19.1363, lng: 72.8277, zoom: 14 },
  { name: "Powai, Mumbai", lat: 19.1176, lng: 72.9060, zoom: 14 },
  { name: "Vashi Sector 17, Navi Mumbai", lat: 19.0771, lng: 72.9986, zoom: 14 },
  { name: "Vashi Railway Station, Navi Mumbai", lat: 19.0645, lng: 72.9950, zoom: 14 },
  { name: "CBD Belapur, Navi Mumbai", lat: 19.0197, lng: 73.0427, zoom: 14 },
  { name: "Panvel, Navi Mumbai", lat: 18.9894, lng: 73.1175, zoom: 14 },
  { name: "Naupada, Thane West", lat: 19.1860, lng: 72.9734, zoom: 14 },
  { name: "Ghodbunder Road, Thane", lat: 19.2612, lng: 72.9647, zoom: 14 }
];

export const MAJOR_INDIAN_HUBS = [
  // Metro & Major Cities (Tier 1)
  { name: "Mumbai, Maharashtra", city: "Mumbai", state: "Maharashtra", lat: 19.0760, lng: 72.8777, tier: 1 },
  { name: "Bandra West, Mumbai", city: "Mumbai", state: "Maharashtra", lat: 19.0596, lng: 72.8295, tier: 1 },
  { name: "BKC (Bandra Kurla Complex), Mumbai", city: "Mumbai", state: "Maharashtra", lat: 19.0657, lng: 72.8687, tier: 1 },
  { name: "Lower Parel, Mumbai", city: "Mumbai", state: "Maharashtra", lat: 18.9953, lng: 72.8304, tier: 1 },
  { name: "Andheri West, Mumbai", city: "Mumbai", state: "Maharashtra", lat: 19.1363, lng: 72.8277, tier: 1 },
  { name: "Powai, Mumbai", city: "Mumbai", state: "Maharashtra", lat: 19.1176, lng: 72.9060, tier: 1 },
  { name: "Vashi, Navi Mumbai", city: "Navi Mumbai", state: "Maharashtra", lat: 19.0771, lng: 72.9986, tier: 1 },
  { name: "CBD Belapur, Navi Mumbai", city: "Navi Mumbai", state: "Maharashtra", lat: 19.0197, lng: 73.0427, tier: 1 },
  { name: "Panvel, Navi Mumbai", city: "Navi Mumbai", state: "Maharashtra", lat: 18.9894, lng: 73.1175, tier: 1 },
  { name: "Thane, Maharashtra", city: "Thane", state: "Maharashtra", lat: 19.1860, lng: 72.9734, tier: 1 },
  { name: "Pune, Maharashtra", city: "Pune", state: "Maharashtra", lat: 18.5204, lng: 73.8567, tier: 1 },
  { name: "Hinjawadi, Pune", city: "Pune", state: "Maharashtra", lat: 18.5913, lng: 73.7389, tier: 1 },
  { name: "Bengaluru, Karnataka", city: "Bengaluru", state: "Karnataka", lat: 12.9716, lng: 77.5946, tier: 1 },
  { name: "Koramangala, Bengaluru", city: "Bengaluru", state: "Karnataka", lat: 12.9352, lng: 77.6245, tier: 1 },
  { name: "Indiranagar, Bengaluru", city: "Bengaluru", state: "Karnataka", lat: 12.9784, lng: 77.6408, tier: 1 },
  { name: "Whitefield, Bengaluru", city: "Bengaluru", state: "Karnataka", lat: 12.9698, lng: 77.7500, tier: 1 },
  { name: "New Delhi, Delhi NCR", city: "New Delhi", state: "Delhi", lat: 28.6139, lng: 77.2090, tier: 1 },
  { name: "Connaught Place, New Delhi", city: "New Delhi", state: "Delhi", lat: 28.6315, lng: 77.2167, tier: 1 },
  { name: "Gurugram (Gurgaon), Haryana", city: "Gurugram", state: "Haryana", lat: 28.4595, lng: 77.0266, tier: 1 },
  { name: "Cyber City, Gurugram", city: "Gurugram", state: "Haryana", lat: 28.4950, lng: 77.0895, tier: 1 },
  { name: "Noida, Uttar Pradesh", city: "Noida", state: "Uttar Pradesh", lat: 28.5355, lng: 77.3910, tier: 1 },
  { name: "Hyderabad, Telangana", city: "Hyderabad", state: "Telangana", lat: 17.3850, lng: 78.4867, tier: 1 },
  { name: "HITEC City, Hyderabad", city: "Hyderabad", state: "Telangana", lat: 17.4435, lng: 78.3772, tier: 1 },
  { name: "Chennai, Tamil Nadu", city: "Chennai", state: "Tamil Nadu", lat: 13.0827, lng: 80.2707, tier: 1 },
  { name: "T. Nagar, Chennai", city: "Chennai", state: "Tamil Nadu", lat: 13.0418, lng: 80.2341, tier: 1 },
  { name: "Kolkata, West Bengal", city: "Kolkata", state: "West Bengal", lat: 22.5726, lng: 88.3639, tier: 1 },
  { name: "Salt Lake Sector V, Kolkata", city: "Kolkata", state: "West Bengal", lat: 22.5867, lng: 88.4178, tier: 1 },
  { name: "Ahmedabad, Gujarat", city: "Ahmedabad", state: "Gujarat", lat: 23.0225, lng: 72.5714, tier: 1 },

  // Tier 2 Hubs & State Capitals
  { name: "Jaipur, Rajasthan", city: "Jaipur", state: "Rajasthan", lat: 26.9124, lng: 75.7873, tier: 2 },
  { name: "Chandigarh, UT", city: "Chandigarh", state: "Chandigarh", lat: 30.7333, lng: 76.7794, tier: 2 },
  { name: "Lucknow, Uttar Pradesh", city: "Lucknow", state: "Uttar Pradesh", lat: 26.8467, lng: 80.9462, tier: 2 },
  { name: "Indore, Madhya Pradesh", city: "Indore", state: "Madhya Pradesh", lat: 22.7196, lng: 75.8577, tier: 2 },
  { name: "Kochi, Kerala", city: "Kochi", state: "Kerala", lat: 9.9312, lng: 76.2673, tier: 2 },
  { name: "Surat, Gujarat", city: "Surat", state: "Gujarat", lat: 21.1702, lng: 72.8311, tier: 2 },
  { name: "Bhopal, Madhya Pradesh", city: "Bhopal", state: "Madhya Pradesh", lat: 23.2599, lng: 77.4126, tier: 2 },
  { name: "Visakhapatnam, Andhra Pradesh", city: "Visakhapatnam", state: "Andhra Pradesh", lat: 17.6868, lng: 83.2185, tier: 2 },
  { name: "Patna, Bihar", city: "Patna", state: "Bihar", lat: 25.5941, lng: 85.1376, tier: 2 },
  { name: "Vadodara, Gujarat", city: "Vadodara", state: "Gujarat", lat: 22.3072, lng: 73.1812, tier: 2 },
  { name: "Coimbatore, Tamil Nadu", city: "Coimbatore", state: "Tamil Nadu", lat: 11.0168, lng: 76.9558, tier: 2 },
  { name: "Nagpur, Maharashtra", city: "Nagpur", state: "Maharashtra", lat: 21.1458, lng: 79.0882, tier: 2 },
  { name: "Nashik, Maharashtra", city: "Nashik", state: "Maharashtra", lat: 19.9975, lng: 73.7898, tier: 2 },
  { name: "Bhubaneswar, Odisha", city: "Bhubaneswar", state: "Odisha", lat: 20.2961, lng: 85.8245, tier: 2 },
  { name: "Varanasi, Uttar Pradesh", city: "Varanasi", state: "Uttar Pradesh", lat: 25.3176, lng: 82.9739, tier: 2 },
  { name: "Amritsar, Punjab", city: "Amritsar", state: "Punjab", lat: 31.6340, lng: 74.8723, tier: 2 },
  { name: "Agra, Uttar Pradesh", city: "Agra", state: "Uttar Pradesh", lat: 27.1767, lng: 78.0081, tier: 2 },
  { name: "Dehradun, Uttarakhand", city: "Dehradun", state: "Uttarakhand", lat: 30.3165, lng: 78.0322, tier: 2 },
  { name: "Guwahati, Assam", city: "Guwahati", state: "Assam", lat: 26.1445, lng: 91.7362, tier: 2 },
  { name: "Raipur, Chhattisgarh", city: "Raipur", state: "Chhattisgarh", lat: 21.2514, lng: 81.6296, tier: 2 },
  { name: "Panaji (Goa)", city: "Panaji", state: "Goa", lat: 15.4909, lng: 73.8278, tier: 2 },
  { name: "Ranchi, Jharkhand", city: "Ranchi", state: "Jharkhand", lat: 23.3441, lng: 85.3096, tier: 2 },
  { name: "Mysuru (Mysore), Karnataka", city: "Mysuru", state: "Karnataka", lat: 12.2958, lng: 76.6394, tier: 2 },
  { name: "Thiruvananthapuram, Kerala", city: "Thiruvananthapuram", state: "Kerala", lat: 8.5241, lng: 76.9366, tier: 2 }
];

export const GLOBAL_CITIES = [
  { name: "Mumbai, India", country: "India", lat: 19.0760, lng: 72.8777, zoom: 12, currency: "₹", symbol: "₹" },
  { name: "New York, USA", country: "USA", lat: 40.7128, lng: -74.0060, zoom: 13, currency: "$", symbol: "$" },
  { name: "London, UK", country: "UK", lat: 51.5074, lng: -0.1278, zoom: 13, currency: "£", symbol: "£" },
  { name: "Tokyo, Japan", country: "Japan", lat: 35.6762, lng: 139.6503, zoom: 13, currency: "¥", symbol: "¥" },
  { name: "Paris, France", country: "France", lat: 48.8566, lng: 2.3522, zoom: 13, currency: "€", symbol: "€" },
  { name: "Dubai, UAE", country: "UAE", lat: 25.2048, lng: 55.2708, zoom: 13, currency: "AED", symbol: "AED " },
  { name: "Singapore", country: "Singapore", lat: 1.3521, lng: 103.8198, zoom: 13, currency: "S$", symbol: "S$" },
  { name: "Sydney, Australia", country: "Australia", lat: -33.8688, lng: 151.2093, zoom: 13, currency: "A$", symbol: "A$" },
  { name: "Berlin, Germany", country: "Germany", lat: 52.5200, lng: 13.4050, zoom: 13, currency: "€", symbol: "€" },
  { name: "Toronto, Canada", country: "Canada", lat: 43.6532, lng: -79.3832, zoom: 13, currency: "C$", symbol: "C$" },
  { name: "San Francisco, USA", country: "USA", lat: 37.7749, lng: -122.4194, zoom: 13, currency: "$", symbol: "$" }
];
