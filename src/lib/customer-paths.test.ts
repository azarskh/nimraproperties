import { describe, expect, it } from "vitest";
import { internalCustomerPath, publicCustomerPath } from "./customer-paths";

describe("customer portal paths", () => {
  it.each([
    ["/seller", "/owner"],
    ["/seller/property/e3a", "/owner/property/e3a"],
    ["/buyer/login", "/seeker/login"],
    ["/buyer/dashboard", "/seeker/dashboard"],
  ])("round trips %s through %s", (internal, external) => {
    expect(publicCustomerPath(internal)).toBe(external);
    expect(internalCustomerPath(external)).toBe(internal);
  });

  it("leaves other routes and prefixes intact", () => {
    for (const pathname of [
      "/admin",
      "/api/workbooks",
      "/owner-tools",
      "/buyers-guide",
      "/saved",
    ]) {
      expect(publicCustomerPath(pathname)).toBe(pathname);
      expect(internalCustomerPath(pathname)).toBe(pathname);
    }
  });
});
