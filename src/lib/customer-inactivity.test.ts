import { describe, expect, it, beforeEach } from "vitest";
import {
  CUSTOMER_IDLE_MS, customerIdleExpired, customerActivity, rememberCustomerActivity,
  beginCustomerAuthentication, customerAuthenticationInProgress, needsCustomerSessionCheck,
} from "./customer-inactivity";

describe("customer device inactivity", () => {
  beforeEach(() => localStorage.clear());
  it("expires only after thirty days and rejects unsafe timestamps", () => {
    const now = 2 * CUSTOMER_IDLE_MS;
    expect(customerIdleExpired(now - CUSTOMER_IDLE_MS, now)).toBe(false);
    expect(customerIdleExpired(now - CUSTOMER_IDLE_MS - 1, now)).toBe(true);
    expect(customerIdleExpired(now - 1, now)).toBe(false);
    expect(customerIdleExpired(0, now)).toBe(true);
    expect(customerIdleExpired(now + 1, now)).toBe(true);
    expect(customerIdleExpired(NaN, now)).toBe(true);
    expect(customerIdleExpired(null, now)).toBe(false);
  });
  it("keeps separate records by account, not by device-wide login", () => {
    const now = 2 * CUSTOMER_IDLE_MS;
    rememberCustomerActivity("owner-test", "seller", now);
    rememberCustomerActivity("seeker-test", "buyer", now - CUSTOMER_IDLE_MS - 1);
    expect(customerActivity("owner-test")).toEqual({ role: "seller", last: now });
    expect(customerIdleExpired(customerActivity("seeker-test")!.last, now)).toBe(true);
    expect(customerActivity("untracked-admin")).toBeNull();
  });
  it("explicit credential flow can defer background checks", () => {
    const done = beginCustomerAuthentication();
    expect(customerAuthenticationInProgress()).toBe(true);
    done();
    expect(customerAuthenticationInProgress()).toBe(false);
  });
  it("gates customer protected routes and installed launch, not Admin or public browse", () => {
    for (const url of ["/owner/dashboard", "/seller/property/a", "/seeker/dashboard", "/buyer/dashboard"])
      expect(needsCustomerSessionCheck(url, "")).toBe(true);
    expect(needsCustomerSessionCheck("/", "?app=1")).toBe(true);
    for (const url of ["/", "/admin/dashboard", "/properties", "/owner/login", "/buyer/login", "/owner-account/recover"])
      expect(needsCustomerSessionCheck(url, "")).toBe(false);
  });
});
