import { expect, it } from "vitest";
import { workbookExport, workbookExportTarget, workbooks } from "./workbooks.server";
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
    appointments: [
      { kind: "visit", property_id: "b", buyer: "u", status: "requested" },
      { id: "tour-1", kind: "visit", property_id: "b", buyer: "u", status: "scheduled" },
    ],
    appointment_events: [],
    managed_visit_stops: [
      {
        appointment_id: "tour-1",
        position: 2,
        property_reference: "PR1",
        listing_title: "Second stop",
      },
    ],
    managed_visit_payments: [
      {
        acceptance_id: "payment-1",
        amount_paise: 25000,
        upi_id: "not-for-workbook@example",
        receipt_reference: "not-for-workbook",
      },
    ],
    property_status_requests: [],
    activity_logs: [],
  };
  const [s, b] = workbooks(data as Parameters<typeof workbooks>[0]);
  expect(s.Sellers).toHaveLength(2);
  expect(JSON.stringify(s)).not.toContain("not-exported");
  expect(b.Leads?.[1]).toContain("PR1");
  expect(b.Leads?.[1]).not.toContain("requested");
  expect(b.Leads?.[2]).toContain("PR2");
  expect(b.Leads?.[2]).toContain("requested, scheduled");
  expect(b.Leads?.[1]).toContain("scheduled");
  expect(b["Tour Stops"][1]).toContain("PR1");
  expect(b["Visit Payments"][1]).toContain(25000);
  expect(JSON.stringify(b["Visit Payments"])).not.toContain("not-for-workbook");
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

it("requires a separate project and Apps Script audience for preview workbook sync", () => {
  const project = "stagingprojectabcdef";
  const preview = {
    VERCEL_ENV: "preview",
    NIMRA_STAGING_SUPABASE_PROJECT: project,
    NIMRA_STAGING_SCRIPT_CLIENT_ID: "isolated-apps-script",
    NIMRA_STAGING_WORKBOOK_OWNER: "workbook@example.invalid",
    SUPABASE_URL: "https://" + project + ".supabase.co",
  };
  expect(workbookExportTarget(preview)).toMatchObject({ mode: "staging" });
  expect(
    workbookExportTarget({ ...preview, SUPABASE_URL: "https://lrljotblgtcwdsscvbya.supabase.co" }),
  ).toBeNull();
  expect(
    workbookExportTarget({
      ...preview,
      NIMRA_SCRIPT_CLIENT_ID: preview.NIMRA_STAGING_SCRIPT_CLIENT_ID,
    }),
  ).toBeNull();
  expect(workbookExportTarget({ ...preview, VERCEL_ENV: "development" })).toBeNull();
  expect(workbookExportTarget({ ...preview, VERCEL_ENV: "production" })).toMatchObject({
    mode: "production",
  });
});
