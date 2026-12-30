import { describe, expect, it } from "vitest";
import { defaultTourFee, defaultVisitFee } from "./visit-pricing";

describe("default visit and tour fees", () => {
  it.each([
    [0, 0],
    [5, 0],
    [5.001, 15000],
    [10, 15000],
    [10.001, 20000],
    [15, 20000],
    [15.001, 25000],
    [20, 25000],
    [20.001, 30000],
    [25, 30000],
    [25.001, 35000],
    [30, 35000],
  ])("prices %s km at %s paise", (km, paise) =>
    expect(defaultVisitFee(km)).toEqual({ kind: "priced", paise }),
  );
  it("separates unverified distances from custom quotations", () => {
    expect(defaultVisitFee(null)).toEqual({ kind: "unverified" });
    expect(defaultVisitFee(30.001)).toEqual({ kind: "quote" });
  });
  it("charges for the farthest property and rejects duplicate or oversized itineraries", () => {
    const stops = [
      { id: "a", distanceKm: 8 },
      { id: "b", distanceKm: 18 },
      { id: "c", distanceKm: 12 },
    ];
    expect(defaultTourFee(stops)).toEqual({ kind: "priced", paise: 25000 });
    expect(
      defaultTourFee([
        { id: "x", distanceKm: 4 },
        { id: "y", distanceKm: 5 },
      ]),
    ).toEqual({
      kind: "priced",
      paise: 0,
    });
    expect(defaultTourFee([...stops, { id: "d", distanceKm: 4 }])).toEqual({
      kind: "invalid_itinerary",
    });
    expect(defaultTourFee([stops[0]!, stops[0]!])).toEqual({ kind: "invalid_itinerary" });
  });
});
