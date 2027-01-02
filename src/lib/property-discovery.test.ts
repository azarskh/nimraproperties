import { describe, expect, it } from "vitest";
import { discoveryType, discoveryTypes } from "./property-discovery";

describe("legacy property discovery", () => {
  it("preserves known property categories and maps configurations", () => {
    expect(discoveryTypes).toHaveLength(7);
    expect(discoveryType("residential", "Apartment", "1 RK")).toBe("1 RK");
    expect(discoveryType("residential", "Apartment", "2 BHK")).toBe("2 BHK");
    expect(discoveryType("residential", "Apartment", "4 BHK+")).toBe("3 BHK & above");
    expect(discoveryType("residential", "Villa / Bungalow", "2 BHK")).toBe("Independent House");
    expect(discoveryType("residential", "Row House", null)).toBe("Independent House");
    expect(discoveryType("plot", "Residential Plot", null)).toBe("Plot/Land");
    expect(discoveryType("commercial", "Showroom", null)).toBe("Commercial Property");
  });
  it("keeps unknown configurations unknown", () => {
    expect(discoveryType("residential", "Apartment", null)).toBeNull();
    expect(discoveryType("residential", "Apartment", "Not applicable")).toBeNull();
    expect(discoveryType("residential", "Apartment", "Studio")).toBeNull();
  });
});
