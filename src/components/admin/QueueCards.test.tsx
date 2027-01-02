import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { flattenServiceLines, requirementCriteria } from "./queue-card-model";
describe("Admin queue card records", () => {
  it("retains parent request and distinct IDs for multiple services without listing unrelated legacy lines", () => {
    const parent = {
      id: "request-a",
      reference: "CS-1",
      location: "Pune",
      source: "website",
      full_name: "Synthetic Customer",
      phone: "+919999999999",
      verified_at: null,
      contact_id: "contact",
      contact_via: "whatsapp",
    };
    const rows = flattenServiceLines(
      [parent],
      [
        {
          id: "line-a",
          concierge_request_id: parent.id,
          service_code: "painting",
          status: "new",
          request_notes: "Paint room",
        },
        {
          id: "line-b",
          concierge_request_id: parent.id,
          service_code: "cleaning",
          status: "quoted",
          request_notes: "Deep clean",
        },
        {
          id: "legacy",
          concierge_request_id: null,
          service_code: "cleaning",
          status: "new",
          request_notes: "Earlier request",
        },
      ],
      { painting: "Painting", cleaning: "Cleaning" },
    );
    expect(rows.map((r) => [r.id, r.title, r.parent.id, r.status])).toEqual([
      ["line-a", "Painting", "request-a", "new"],
      ["line-b", "Cleaning", "request-a", "quoted"],
    ]);
  });
  it("shows the actual criteria without adding absent values", () => {
    expect(
      requirementCriteria({
        purpose: "sell",
        types: ["Apartment"],
        bhk: ["2 BHK"],
        localities: ["Dhanori"],
        max_price: 5000000,
      }),
    ).toContain("Buy · Apartment · 2 BHK · Dhanori");
    expect(requirementCriteria({})).toBe("");
  });
});
