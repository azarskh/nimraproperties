import { expect, it } from "vitest";
import { areaError, availabilityDateInIndia, readTerms, termsPayload } from "./listing-terms";

it("uses the IST date at midnight and keeps calendar days across month boundaries", () => {
  expect(availabilityDateInIndia(0, new Date("2027-01-31T18:29:59Z"))).toBe("2027-01-31");
  expect(availabilityDateInIndia(0, new Date("2027-01-31T18:30:00Z"))).toBe("2027-02-01");
  expect(availabilityDateInIndia(30, new Date("2027-01-31T18:30:00Z"))).toBe("2027-03-03");
});

it("round-trips rental conditions and keeps them off sales and commercial listings", () => {
  const terms = readTerms();
  Object.assign(terms.values, {
    occupancy: "Family|Shared occupancy / bachelors",
    cooking_policy: "No cooking restrictions",
    pet_policy: "Discuss with owner",
    smoking_policy: "Not allowed",
    maximum_occupants: "3",
    vastu: "Not verified by owner",
  });
  const payload = termsPayload(terms, "residential", "rent");
  expect(readTerms(payload).values).toMatchObject({
    occupancy: "Family|Shared occupancy / bachelors",
    cooking_policy: "No cooking restrictions",
    pet_policy: "Discuss with owner",
    smoking_policy: "Not allowed",
    maximum_occupants: "3",
    vastu: "Not verified by owner",
  });
  expect(termsPayload(terms, "residential", "sell").listing_terms).not.toHaveProperty("rental_use");
  expect(termsPayload(terms, "commercial", "lease").listing_terms).not.toHaveProperty("rental_use");
  terms.values["occupancy"] = "No preference|Family";
  expect(
    termsPayload(terms, "residential", "rent").listing_terms.rental_use?.["occupancy"],
  ).toEqual(["No preference"]);
});
import { formatPrice } from "./format";
import { guestIds, key } from "./guest-saves";

it("keeps private data out of public terms across submission, approval and editing", () => {
  const original = {
    listing_terms: {
      plot_area: 2.5,
      plot_unit: "Guntha",
      lease_frequency: "Quarterly",
      maintenance_included: true,
      maintenance_frequency: "Yearly",
      lock_months: 3,
      agreement_months: 24,
    },
    maintenance: 500,
    deposit: 7000,
    price_negotiable: true,
    private_pricing: { minimum: 9876, notes: "seller only" },
    visit_availability: {
      days: { Monday: ["09:00", "16:30"] },
      dates: ["2027-07-02"],
      instructions: "private instructions",
      duration: "40",
    },
  };
  const draft = termsPayload(readTerms(original), "plot", "lease");
  expect(draft).toMatchObject(original);
  expect(termsPayload(readTerms(draft), "plot", "lease")).toEqual(draft);
  expect(JSON.stringify(draft.listing_terms)).not.toMatch(/seller only|private instructions|9876/);
  expect(formatPrice(12000, "lease", draft.listing_terms)).toBe("₹12,000/quarter");
});
it("drops inapplicable terms when changing category and purpose", () => {
  const t = readTerms({
    deposit: 9000,
    builtup_area: 1020,
    listing_terms: { lease_frequency: "Upfront", plot_area: 80, agreement_months: 20 },
  });
  expect(termsPayload(t, "plot", "rent").builtup_area).toBeNull();
  expect(termsPayload(t, "commercial", "sell")).toMatchObject({
    builtup_area: 1020,
    deposit: null,
    listing_terms: { plot_area: null, lease_frequency: null, agreement_months: null },
  });
});
it("reads guest favourites across reloads, ignoring duplicates and malformed storage", () => {
  const id = crypto.randomUUID();
  localStorage.setItem(key, JSON.stringify([id, id, 42, "invalid"]));
  expect(guestIds()).toEqual([id]);
  localStorage.setItem(key, "invalid");
  expect(guestIds()).toEqual([]);
  localStorage.removeItem(key);
});

it("preserves optional built-up measurements independently of carpet area", () => {
  const terms = readTerms({ builtup_area: 850.5 });
  expect(areaError(terms, "residential", 900)).toMatch(/smaller/);
  expect(areaError(terms, "commercial", "850.5")).toBe("");
  expect(areaError(terms, "plot", 900)).toBe("");
  expect(termsPayload(terms, "plot", "sell").builtup_area).toBeNull();
  expect(
    termsPayload(readTerms({ carpet_area: 300 }), "residential", "sell").builtup_area,
  ).toBeNull();
  expect(termsPayload(terms, "commercial", "rent").builtup_area).toBe(850.5);
});
