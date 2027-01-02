export const discoveryTypesByCategory = {
  residential: ["1 RK", "1 BHK", "2 BHK", "3 BHK & above", "Independent House"],
  plot: ["Plot/Land"],
  commercial: ["Commercial Property"],
} as const;

export const discoveryTypes = Object.values(discoveryTypesByCategory).flat();
export type DiscoveryType = (typeof discoveryTypes)[number];

export function isDiscoveryType(value: string): value is DiscoveryType {
  return discoveryTypes.some((type) => type === value);
}

export function discoveryType(
  category: string,
  type: string,
  configuration?: string | null,
): DiscoveryType | null {
  if (category === "plot") return "Plot/Land";
  if (category === "commercial") return "Commercial Property";
  if (category !== "residential") return null;
  if (/house|villa|bungalow/i.test(type)) return "Independent House";
  const home = (configuration?.trim() && configuration !== "Not applicable" ? configuration : type)
    .replace(/\s/g, "")
    .toUpperCase();
  if (home === "1RK") return "1 RK";
  if (home === "1BHK") return "1 BHK";
  if (home === "2BHK") return "2 BHK";
  if (/^([3-9]|[1-9][0-9]+)\+?BHK/.test(home)) return "3 BHK & above";
  return null;
}

export const puneLocalities = [
  "Aundh",
  "Balewadi",
  "Baner",
  "Bavdhan",
  "Chandan Nagar",
  "Dhanori",
  "Hadapsar",
  "Hinjawadi",
  "Kalyani Nagar",
  "Kharadi",
  "Kondhwa",
  "Koregaon Park",
  "Kothrud",
  "Lohegaon",
  "Magarpatta",
  "Mundhwa",
  "Pashan",
  "Pimpri",
  "Shivajinagar",
  "Viman Nagar",
  "Wadgaon Sheri",
  "Wagholi",
  "Wakad",
  "Yerawada",
];

export const discoveryAmenities = [
  "Clubhouse",
  "Swimming Pool",
  "Lift",
  "Fire Safety",
  "Intercom",
  "Children's Play Area",
  "Shopping Center",
  "Garden",
  "Sewage Treatment Plant",
  "Visitor Parking",
  "Gas Pipeline",
  "Internet Provided",
  "Gym",
  "Power Backup",
] as const;

export const amenityAliases: Record<string, readonly string[]> = {
  Lift: ["Lift", "Lift / Elevator"],
  Garden: ["Garden", "Garden / Landscaped Area", "Landscaped Garden"],
};

export const interiorFeatures = [
  "Modular Kitchen",
  "Wardrobes",
  "Air Conditioning",
  "Water Heater / Geyser",
  "Attached Bathroom",
] as const;

export const waterSupplyChoices = [
  { label: "Corporation", tag: "PMC / Municipal Corporation Water" },
  { label: "Borewell", tag: "Borewell Water" },
  { label: "Both", tag: "Both Municipal and Borewell" },
] as const;

export const gatedSecurityChoices = [
  { label: "Yes", tag: "Gated Society" },
  { label: "No", tag: "No Gated Security" },
] as const;
