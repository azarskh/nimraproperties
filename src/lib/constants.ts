import { isolatedReview } from "./visual-preview";
export const CONTACT = isolatedReview
  ? { callPhone: "+1 2025550100", whatsappPhone: "+1 2025550100", email: "review@example.invalid" }
  : {
      callPhone: "+91 9881666837",
      whatsappPhone: "+91 9763344377",
      email: "nimra.properties09@gmail.com",
    };

export const telHref = (p: string) => `tel:${p.replace(/\s/g, "")}`;
export const waHref = (p: string, text?: string) =>
  `https://wa.me/${p.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

export const CATEGORIES = [
  { value: "residential", label: "Residential" },
  { value: "commercial", label: "Commercial" },
  { value: "plot", label: "Plot / Land" },
] as const;

export const PURPOSES = [
  { value: "sell", label: "Sell", buyLabel: "Buy" },
  { value: "rent", label: "Rent", buyLabel: "Rent" },
  { value: "lease", label: "Lease", buyLabel: "Lease" },
] as const;

export const PROPERTY_TYPES_BY_CATEGORY = {
  residential: [
    "Apartment",
    "Independent House",
    "Villa / Bungalow",
    "Villa",
    "Row House",
    "Other Residential",
  ],
  commercial: [
    "Commercial Property",
    "Office Space",
    "Shop / Showroom",
    "Shop",
    "Showroom",
    "Warehouse",
    "Industrial Property",
    "Other Commercial",
  ],
  plot: [
    "Residential Plot",
    "Commercial Plot",
    "Open Land",
    "Agricultural Land",
    "Plot",
    "Land",
    "Other Land",
  ],
} as const;

export const PROPERTY_TYPES = Object.values(PROPERTY_TYPES_BY_CATEGORY).flat();

export const BHK_OPTIONS = [
  "1 RK",
  "1 BHK",
  "2 BHK",
  "3 BHK",
  "4 BHK",
  "4 BHK+",
  "5+ BHK",
  "Not applicable",
];
export const AMENITY_CATEGORIES = [
  {
    label: "Parking",
    items: [
      "Covered Parking",
      "Open Parking",
      "Reserved Parking",
      "Two-wheeler Parking",
      "No Parking Available",
      "Parking",
    ],
  },
  {
    label: "Water Supply",
    items: [
      "PMC / Municipal Corporation Water",
      "Borewell Water",
      "Both Municipal and Borewell",
      "Tanker Water",
      "24-hour Water Supply",
      "24/7 Water Supply",
      "Other Water Supply",
    ],
  },
  {
    label: "Building & Society Facilities",
    items: [
      "Lift / Elevator",
      "Lift",
      "24x7 Security",
      "Security",
      "CCTV Surveillance",
      "CCTV",
      "Power Backup",
      "Fire Safety",
      "Intercom",
      "Gated Society",
      "Visitor Parking",
    ],
  },
  {
    label: "Recreation & Family",
    items: [
      "Children's Play Area",
      "Garden / Landscaped Area",
      "Landscaped Garden",
      "Clubhouse",
      "Swimming Pool",
      "Gym",
      "Indoor Games",
      "Walking / Jogging Track",
      "Community Hall",
    ],
  },
  {
    label: "Property Features",
    items: [
      "Balcony",
      "Attached Bathroom",
      "Modular Kitchen",
      "Furnished",
      "Semi-Furnished",
      "Unfurnished",
      "Wardrobes",
      "Air Conditioning",
      "Water Heater / Geyser",
    ],
  },
  {
    label: "Other Facilities",
    items: [
      "Rainwater Harvesting",
      "Solar Water Heating",
      "Waste Management",
      "EV Charging",
      "Pet-Friendly",
      "Senior Citizen-Friendly",
    ],
  },
] as const;

export const AMENITIES = AMENITY_CATEGORIES.flatMap((category) => category.items);

export const PROPERTY_PHOTO_CATEGORIES = [
  "Living Room",
  "Master Bedroom",
  "Additional Bedrooms",
  "Kitchen",
  "Bathroom",
  "Balcony",
  "Gallery/Terrace",
  "Building Exterior",
  "Society Amenities",
  "Parking",
  "Other",
] as const;
export const AGE_OPTIONS = [
  "New / Under construction",
  "0-1 Years",
  "1-5 Years",
  "5-10 Years",
  "10+ Years",
  "Not sure",
];
export const PARKING_OPTIONS = ["Bike", "Car", "Both", "None"] as const;
export const FACING_OPTIONS = [
  "East",
  "West",
  "North",
  "South",
  "North-East",
  "North-West",
  "South-East",
  "South-West",
  "Not sure",
];
export const POSSESSION_OPTIONS = ["Ready to Move", "Under Construction", "Not sure"];
export const FURNISHING_OPTIONS = ["Unfurnished", "Semi-Furnished", "Fully Furnished"];

export const BUDGET_PRESETS = [
  { label: "Any", min: undefined, max: undefined },
  { label: "Under ₹50 Lakh", min: undefined, max: 5000000 },
  { label: "₹50 Lakh – ₹1 Cr", min: 5000000, max: 10000000 },
  { label: "₹1 Cr – ₹2 Cr", min: 10000000, max: 20000000 },
  { label: "Above ₹2 Cr", min: 20000000, max: undefined },
];
