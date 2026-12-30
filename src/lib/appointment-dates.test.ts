import { describe, expect, it } from "vitest";
import { inAppointmentPeriod } from "./appointment-dates";

describe("appointment date filters", () => {
  const justAfterMidnightIst = new Date("2026-12-31T18:45:00Z");

  it("resets Today and Tomorrow by the India calendar at midnight", () => {
    expect(inAppointmentPeriod("2026-12-31T18:20:00Z", "today", "", "", justAfterMidnightIst)).toBe(
      false,
    );
    expect(inAppointmentPeriod("2026-12-31T19:00:00Z", "today", "", "", justAfterMidnightIst)).toBe(
      true,
    );
    expect(
      inAppointmentPeriod("2027-01-01T18:35:00Z", "tomorrow", "", "", justAfterMidnightIst),
    ).toBe(true);
  });

  it("keeps unscheduled requests in All and uses inclusive local dates for ranges", () => {
    expect(inAppointmentPeriod(null, "all", "", "", justAfterMidnightIst)).toBe(true);
    expect(inAppointmentPeriod(null, "upcoming", "", "", justAfterMidnightIst)).toBe(false);
    expect(inAppointmentPeriod("2027-01-01T18:20:00Z", "custom", "2027-01-01", "2027-01-01")).toBe(
      true,
    );
    expect(inAppointmentPeriod("2027-01-01T18:35:00Z", "custom", "2027-01-01", "2027-01-01")).toBe(
      false,
    );
  });
});
