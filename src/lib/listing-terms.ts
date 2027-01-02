import { documentKeys, privateIntakeKeys, privateListingIntake } from "./private-listing-intake";
export const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const periods = ["Monthly", "Quarterly", "Half-yearly", "Yearly"];
export const propertyAgeOptions = [
  "Under construction",
  "Newly constructed",
  "Less than 1 year",
  "1–5 years",
  "5–10 years",
  "10–15 years",
  "15–20 years",
  "20+ years",
] as const;

export function availabilityDateInIndia(daysFromToday: number, now = new Date()) {
  const date = now.toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  const calendarDay = new Date(`${date}T00:00:00Z`);
  calendarDay.setUTCDate(calendarDay.getUTCDate() + daysFromToday);
  return calendarDay.toISOString().slice(0, 10);
}
export const occupancyOptions = [
  "No preference",
  "Family",
  "Shared occupancy / bachelors",
  "Working professionals",
  "Students",
  "Couples",
] as const;
export const vastuOptions = [
  "Owner declares Vastu aligned",
  "Owner declares not Vastu aligned",
  "Not verified by owner",
] as const;
export const rentalUseOptions = {
  cooking_policy: [
    "No cooking restrictions",
    "Vegetarian cooking only",
    "Vegetarian and non-vegetarian cooking allowed",
  ],
  pet_policy: ["Allowed", "Not allowed", "Discuss with owner"],
  smoking_policy: ["Allowed", "Not allowed"],
} as const;
export const rentalUseLabels = {
  cooking_policy: "Cooking within the property",
  pet_policy: "Pets",
  smoking_policy: "Smoking",
} as const;
export const rentalUseKeys = Object.keys(rentalUseOptions) as (keyof typeof rentalUseOptions)[];
export function isResidentialRental(category: string, purpose: string) {
  return category === "residential" && (purpose === "rent" || purpose === "lease");
}
export const propertyAccessOptions = [
  "Owner",
  "Caretaker",
  "Building security",
  "Authorised representative",
] as const;
export type Slots = {
  days: Record<string, string[]>;
  duration: string;
  dates: string[];
  instructions: string;
  access?: string;
};
type Fields = Record<string, string>;
export const existingSpecificationLabels = {
  facing: "Main entrance facing",
  furnishing: "Furnishing",
  floor_number: "Floor number",
  total_floors: "Total floors",
  property_age: "Property age",
  possession_status: "Possession status",
} as const;
export const existingSpecificationKeys = Object.keys(
  existingSpecificationLabels,
) as (keyof typeof existingSpecificationLabels)[];
export const specificationLabels = {
  balconies: "Balconies",
  bathrooms: "Bathrooms",
  parking_spaces: "Parking spaces",
  available_from: "Available from",
  availability_note: "Availability notes",
  maintenance_note: "Maintenance notes",
  notice_months: "Notice period (months)",
  property_rules: "Property and society rules",
} as const;
export const specificationKeys = Object.keys(
  specificationLabels,
) as (keyof typeof specificationLabels)[];
export type Terms = { values: Fields; visits: Slots };
function obj(x: unknown): Record<string, unknown> {
  return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
}
function str(x: unknown) {
  return typeof x === "string" || typeof x === "number" ? String(x) : "";
}
function strings(x: unknown) {
  return Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : [];
}
export function readTerms(input?: unknown): Terms {
  const row = obj(input),
    pub = obj(row["listing_terms"]),
    priv = obj(row["private_pricing"]),
    v = obj(row["visit_availability"]);
  const values: Fields = {};
  for (const key of ["maintenance", "deposit", "builtup_area", "parking"])
    values[key] = str(row[key]);
  for (const key of existingSpecificationKeys) values[key] = str(row[key]);
  const intake = obj(priv["owner_intake"]);
  const documents = obj(intake["documents"]);
  for (const key of privateIntakeKeys) values[key] = str(intake[key]);
  for (const key of documentKeys) values["doc_" + key] = str(documents[key]);
  for (const key of ["minimum", "notes"]) values[key] = str(priv[key]);
  for (const key of [
    "agreement_months",
    "lock_months",
    "plot_area",
    "plot_unit",
    "maintenance_frequency",
    "lease_frequency",
  ])
    values[key] = str(pub[key]);
  values["negotiable"] = row["price_negotiable"] === true ? "Yes" : "No";
  values["included"] = pub["maintenance_included"] === true ? "Included" : "Separate";
  const use = obj(pub["rental_use"]);
  for (const key of [...rentalUseKeys, "maximum_occupants"]) values[key] = str(use[key]);
  values["occupancy"] = strings(use["occupancy"]).join("|");
  values["vastu"] = str(pub["vastu"]);
  const specifications = obj(pub["specifications"]);
  for (const key of specificationKeys) values[key] = str(specifications[key]);
  return {
    values,
    visits: {
      days: Object.fromEntries(days.map((day) => [day, strings(obj(v["days"])[day])])),
      duration: str(v["duration"]),
      dates: strings(v["dates"]),
      instructions: str(v["instructions"]),
      access: str(v["access"]),
    },
  };
}
export function termsPayload({ values: f, visits }: Terms, category: string, purpose: string) {
  const num = (k: string) => (f[k] && Number.isFinite(Number(f[k])) ? Number(f[k]) : null);
  const rental = purpose !== "sell",
    plot = category === "plot";
  const rentalUse: Record<string, string | number | string[]> = {};
  if (isResidentialRental(category, purpose)) {
    for (const key of rentalUseKeys) {
      const selected = rentalUseOptions[key].find((option) => option === f[key]);
      if (selected) rentalUse[key] = selected;
    }
    const maximum = num("maximum_occupants");
    if (maximum !== null && Number.isSafeInteger(maximum) && maximum > 0)
      rentalUse["maximum_occupants"] = maximum;
    const occupancy = occupancyOptions.filter((option) =>
      f["occupancy"]?.split("|").includes(option),
    );
    if (occupancy.length)
      rentalUse["occupancy"] = occupancy.includes("No preference") ? ["No preference"] : occupancy;
  }
  const vastu = !plot && vastuOptions.find((option) => option === f["vastu"]);
  const specifications: Record<string, string | number> = {};
  for (const key of specificationKeys) {
    if (
      (plot && ["balconies", "bathrooms", "parking_spaces"].includes(key)) ||
      (!rental && key === "notice_months") ||
      (!isResidentialRental(category, purpose) && key === "property_rules")
    )
      continue;
    const value = f[key]?.trim();
    if (!value) continue;
    if (["balconies", "bathrooms", "parking_spaces", "notice_months"].includes(key)) {
      const count = Number(value);
      if (Number.isInteger(count) && count >= 0 && count <= 999) specifications[key] = count;
    } else if (key !== "available_from" || /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      specifications[key] = value.slice(0, 500);
    }
  }
  return {
    facing: f["facing"]?.trim() || null,
    parking: f["parking"]?.trim() || null,
    furnishing: f["furnishing"]?.trim() || null,
    property_age: f["property_age"]?.trim() || null,
    possession_status: f["possession_status"]?.trim() || null,
    floor_number: num("floor_number"),
    total_floors: num("total_floors"),
    price_negotiable: f["negotiable"] === "Yes",
    maintenance: num("maintenance"),
    deposit: rental ? num("deposit") : null,
    builtup_area: plot ? null : num("builtup_area"),
    listing_terms: {
      ...(Object.keys(rentalUse).length ? { rental_use: rentalUse } : {}),
      ...(vastu ? { vastu } : {}),
      ...(Object.keys(specifications).length ? { specifications } : {}),
      maintenance_included: f["included"] === "Included",
      maintenance_frequency: f["maintenance_frequency"] || "Monthly",
      agreement_months: rental ? num("agreement_months") : null,
      lock_months: rental ? num("lock_months") : null,
      lease_frequency: purpose === "lease" ? f["lease_frequency"] || "Monthly" : null,
      plot_area: plot ? num("plot_area") : null,
      plot_unit: plot ? f["plot_unit"] || "sq. ft." : null,
    },
    private_pricing: {
      minimum: num("minimum"),
      notes: f["notes"] || "",
      owner_intake: privateListingIntake(category, purpose, f),
    },
    visit_availability: visits,
  };
}

export function areaError(terms: Terms, category: string, carpet: unknown) {
  const built = terms.values["builtup_area"];
  return category !== "plot" && built && Number(built) < Number(carpet)
    ? "Built-up area cannot be smaller than carpet area."
    : "";
}
