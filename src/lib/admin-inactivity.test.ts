import { describe, expect, it } from "vitest";
import { ADMIN_IDLE_MS, adminIdleExpired } from "./admin-inactivity";
describe("admin inactivity", () => {
  const now = 100 * ADMIN_IDLE_MS;
  it("keeps recently active sessions and expires exactly at 24 hours", () => {
    expect(adminIdleExpired(now - ADMIN_IDLE_MS + 1, now)).toBe(false);
    expect(adminIdleExpired(now - ADMIN_IDLE_MS, now)).toBe(true);
    expect(adminIdleExpired(now - ADMIN_IDLE_MS * 2, now)).toBe(true);
  });
  it("handles no prior marker without rejecting an already verified migration-era session", () => {
    expect(adminIdleExpired(null, now)).toBe(false);
  });
  it("rejects invalid and future timestamps", () => {
    expect(adminIdleExpired(NaN, now)).toBe(true);
    expect(adminIdleExpired(now + 1, now)).toBe(true);
    expect(adminIdleExpired(0, now)).toBe(true);
  });
});
