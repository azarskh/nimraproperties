export const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const periods = ["Monthly", "Quarterly", "Half-yearly", "Yearly"];
export type Slots = {
  days: Record<string, string[]>;
  duration: string;
  dates: string[];
  instructions: string;
};
type Fields = Record<string, string>;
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
  for (const key of ["maintenance", "deposit", "builtup_area"]) values[key] = str(row[key]);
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
  return {
    values,
    visits: {
      days: Object.fromEntries(days.map((day) => [day, strings(obj(v["days"])[day])])),
      duration: str(v["duration"]),
      dates: strings(v["dates"]),
      instructions: str(v["instructions"]),
    },
  };
}
export function termsPayload({ values: f, visits }: Terms, category: string, purpose: string) {
  const num = (k: string) => (f[k] && Number.isFinite(Number(f[k])) ? Number(f[k]) : null);
  const rental = purpose !== "sell",
    plot = category === "plot";
  return {
    price_negotiable: f["negotiable"] === "Yes",
    maintenance: num("maintenance"),
    deposit: rental ? num("deposit") : null,
    builtup_area: plot ? null : num("builtup_area"),
    listing_terms: {
      maintenance_included: f["included"] === "Included",
      maintenance_frequency: f["maintenance_frequency"] || "Monthly",
      agreement_months: rental ? num("agreement_months") : null,
      lock_months: rental ? num("lock_months") : null,
      lease_frequency: purpose === "lease" ? f["lease_frequency"] || "Monthly" : null,
      plot_area: plot ? num("plot_area") : null,
      plot_unit: plot ? f["plot_unit"] || "sq. ft." : null,
    },
    private_pricing: { minimum: num("minimum"), notes: f["notes"] || "" },
    visit_availability: visits,
  };
}

export function areaError(terms: Terms, category: string, carpet: unknown) {
  const built = terms.values["builtup_area"];
  return category !== "plot" && built && Number(built) < Number(carpet)
    ? "Built-up area cannot be smaller than carpet area."
    : "";
}
