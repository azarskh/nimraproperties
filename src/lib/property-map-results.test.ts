import { expect, it } from "vitest";
import { hasMapCoordinates, visiblePropertiesForView } from "./property-map-results";

it("does not hide listings without verified coordinates on map, grid or list", () => {
  const items = [{ id: "new property", latitude: null, longitude: null }];
  const bounds: [number, number, number, number] = [18, 73, 19, 74];
  for (const view of ["map", "grid", "list"] as const)
    expect(visiblePropertiesForView(items, view, bounds)).toEqual(items);
  expect(hasMapCoordinates(items[0]!)).toBe(false);
});
it("limits only map cards with known coordinates to the viewport and never carries bounds to grid or list", () => {
  const items = [
    { id: "mapped", latitude: 18.5, longitude: 73.5 },
    { id: "unmapped", latitude: null, longitude: null },
    { id: "outside", latitude: 20, longitude: 70 },
  ];
  const bounds: [number, number, number, number] = [18, 73, 19, 74];
  expect(visiblePropertiesForView(items, "map", bounds).map((item) => item.id)).toEqual([
    "mapped",
    "unmapped",
  ]);
  expect(visiblePropertiesForView(items, "list", bounds)).toEqual(items);
  expect(visiblePropertiesForView(items, "grid", bounds)).toEqual(items);
});
