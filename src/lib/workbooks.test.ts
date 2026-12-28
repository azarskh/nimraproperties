import { expect, it } from "vitest";
import { workbookExport, workbooks } from "./workbooks.server";
import { publicPage } from "./public-page";
it("denies missing authorization", async () => {
  expect(
    (await workbookExport(new Request("https://example.org", { method: "POST" }))).status,
  ).toBe(403);
});
it("keeps separate property leads, excludes staff and never exports extra private columns", () => {
  const data = {
    user_roles: [{ user_id: "admin" }],
    seller_profiles: [{ user_id: "admin" }, { user_id: "seller", password: "not-exported" }],
    seller_contacts: [],
    seller_applications: [],
    buyer_profiles: [],
    site_visits: [],
    photo_shoots: [],
    properties: [
      { id: "a", ref_code: "PR1" },
      { id: "b", ref_code: "PR2" },
    ],
    enquiries: [
      { id: "1", buyer_id: "u", property_id: "a" },
      { id: "2", buyer_id: "u", property_id: "b" },
    ],
    appointments: [{ kind: "visit", property_id: "b", buyer: "u", status: "requested" }],
    appointment_events: [],
    property_status_requests: [],
    activity_logs: [],
  };
  const [s, b] = workbooks(data as Parameters<typeof workbooks>[0]);
  expect(s.Sellers).toHaveLength(2);
  expect(JSON.stringify(s)).not.toContain("not-exported");
  expect(b.Leads?.[1]).toContain("PR1");
  expect(b.Leads?.[1]).not.toContain("requested");
  expect(b.Leads?.[2]).toContain("PR2");
  expect(b.Leads?.[2]).toContain("requested");
});
it("drops private analytics routes and removes identifiers", () => {
  const view = (url: string) => publicPage({ url, type: "pageview" });
  expect(view("/admin/sellers/123")).toBeNull();
  expect(view("/buyer/dashboard")).toBeNull();
  expect(view("https://preview.example.org/")).toBeNull();
  expect(view("/properties/test?name=private")?.url).toBe(
    "https://nimraproperties.vercel.app/properties/detail",
  );
});
