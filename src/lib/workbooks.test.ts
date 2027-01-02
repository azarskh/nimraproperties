import { readFileSync } from "node:fs";
import vm from "node:vm";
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
    concierge_collections: [
      {
        id: "collection-1",
        requirement_id: "rq-1",
        token_hash: "not-for-workbook",
        opened_at: null,
      },
    ],
    concierge_collection_properties: [
      { collection_id: "collection-1", property_id: "a", position: 1, snapshot_title: "Apartment" },
    ],
    concierge_visit_feedback: [
      {
        id: "feedback-1",
        stop_id: "stop-1",
        requirement_id: "rq-1",
        response: "interested",
        comment: "not-for-workbook",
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
  expect(b["Concierge Collection Properties"][1]?.[0]).toBe("collection-1:a");
  expect(b["Concierge Visit Feedback"][1]).toContain("interested");
  expect(JSON.stringify(b["Concierge Collections"])).not.toContain("not-for-workbook");
  expect(JSON.stringify(b["Concierge Visit Feedback"])).not.toContain("not-for-workbook");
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

it("upserts the same concierge ID and leaves local formula columns intact", () => {
  const cells: (string | number)[][] = [
    ["id", "status", "Calculation"],
    ["RQ-1", "matching", "=1+1"],
  ];
  const sheet = {
    getLastRow: () => cells.length,
    getMaxRows: () => 100,
    getRange: (row: number, col: number, height = 1, width = 1) => ({
      getNote: () => "Nimra managed",
      getValues: () =>
        cells.slice(row - 1, row + height - 1).map((line) => line.slice(col - 1, col + width - 1)),
      setValues: (values: (string | number)[][]) => {
        values.forEach((line, y) => {
          const existing = (cells[row + y - 1] ??= []);
          line.forEach((value, x) => {
            existing[col + x - 1] = value;
          });
        });
      },
    }),
  };
  const context = vm.createContext({
    book: { getSheetByName: () => sheet },
    rows: [
      ["id", "status"],
      ["RQ-1", "review"],
      ["RQ-2", "=unsafe()"],
    ],
  });
  vm.runInContext(readFileSync("integrations/workbooks/Code.gs", "utf8"), context);
  vm.runInContext("upsertConcierge_(book,'Concierge Requirements',rows)", context);
  vm.runInContext("upsertConcierge_(book,'Concierge Requirements',rows)", context);
  expect(cells).toEqual([
    ["id", "status", "Calculation"],
    ["RQ-1", "review", "=1+1"],
    ["RQ-2", "'=unsafe()"],
  ]);
});

it("exports each guided visit by stable appointment ID with independent admin and seeker outcomes", () => {
  const data = {
    user_roles: [],
    seller_profiles: [],
    seller_contacts: [],
    seller_applications: [],
    buyer_profiles: [],
    properties: [],
    enquiries: [],
    photo_shoots: [],
    site_visits: [],
    appointments: [
      { id: "v1", kind: "visit", status: "completed", guided_group_id: "g1" },
      { id: "v2", kind: "visit", status: "completed", guided_group_id: "g1" },
      { id: "group-anchor", kind: "blocked", status: "scheduled" },
    ],
    appointment_events: [],
    property_status_requests: [],
    activity_logs: [],
    guided_visit_details: [
      {
        appointment_id: "v1",
        assessment: "interested",
        actual_response: "not_interested",
        follow_up_date: "2035-01-03",
        notes: "Call tomorrow",
        response_comment: "Different budget",
      },
      { appointment_id: "v2", assessment: "follow_up_required", actual_response: "interested" },
    ],
  };
  const [, buyer] = workbooks(data as Parameters<typeof workbooks>[0]);
  expect(buyer.Visits).toHaveLength(3);
  expect(buyer.Visits[1]?.[0]).toBe("v1");
  expect(buyer.Visits[1]).toContain("not_interested");
  expect(buyer.Visits[1]).toContain("interested");
  expect(buyer.Visits[1]).toContain("Call tomorrow");
  expect(buyer.Visits[2]?.[0]).toBe("v2");
  expect(buyer.Visits[2]).toContain("follow_up_required");
  expect(buyer.Visits[2]).not.toContain("Call tomorrow");
});

it("keeps post-closure cancellation and refunds visible without double counting copied token receipts", () => {
  const base = {
    user_roles: [],
    seller_profiles: [],
    seller_contacts: [],
    seller_applications: [],
    buyer_profiles: [],
    site_visits: [],
    photo_shoots: [],
    properties: [],
    enquiries: [],
    appointments: [],
    appointment_events: [],
    property_status_requests: [],
    activity_logs: [],
    concierge_deals: [
      {
        id: "deal-1",
        status: "closed",
        brokerage_stage: "token",
        post_closure_cancelled_at: "2027-01-02",
      },
    ],
    brokerage_settlements: [{ id: "settlement-1", concierge_deal_id: "deal-1" }],
    brokerage_receipts: [
      { settlement_id: "settlement-1", payer: "seeker", amount_paise: 10000000 },
      { settlement_id: "settlement-1", payer: "owner", amount_paise: 10000000 },
    ],
    concierge_token_brokerage_receipts: [
      { deal_id: "deal-1", payer: "seeker", amount_paise: 10000000 },
    ],
    concierge_token_refund_reviews: [
      {
        deal_id: "deal-1",
        party: "seeker",
        approved_refund_paise: 8500000,
        refunded_at: "2027-01-02",
      },
      { deal_id: "deal-1", party: "owner", approved_refund_paise: 8500000, refunded_at: null },
    ],
  };
  const [, b] = workbooks(base as Parameters<typeof workbooks>[0]);
  const [head, row] = b["Concierge Deals"]!;
  const item = Object.fromEntries(head!.map((h, i) => [String(h), row![i]]));
  expect(item).toMatchObject({
    status: "closed",
    post_closure_cancelled_at: "2027-01-02",
    owner_gross_received_paise: 10000000,
    seeker_gross_received_paise: 10000000,
    owner_refund_paid_paise: 0,
    seeker_refund_paid_paise: 8500000,
    owner_net_received_paise: 10000000,
    seeker_net_received_paise: 1500000,
  });
  expect(b["Brokerage Settlements"]![1]).toContain("2027-01-02");
});
