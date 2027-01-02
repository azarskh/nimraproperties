import { documentKeys } from "./private-listing-intake";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { supabaseAdmin } from "../integrations/supabase/client.server";
import { readTerms, rentalUseKeys, specificationKeys } from "./listing-terms";

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
type Row = Record<string, string | number | null>;
const profiles = "user_id,full_name,phone,email,created_at";
const columns = {
  user_roles: "user_id",
  seller_profiles: profiles,
  buyer_profiles: profiles,
  seller_contacts: "id,auth_user_id,full_name,phone,email,created_at",
  properties:
    "id,ref_code,title,seller_user_id,seller_contact_id,property_type,purpose,locality,price,status,created_at",
  seller_applications:
    "id,ref_code,property_id,title,owner_user_id,seller_contact_id,owner_name,owner_phone,owner_email,property_type,purpose,locality,expected_price,status,created_at",
  enquiries:
    "id,ref_code,buyer_id,name,phone,email,kind,property_id,property_ref,status,message,notes,created_at",
  appointments:
    "id,kind,visit_id,shoot_id,property_id,buyer,seller,status,slot,retained_slot,original_slot,reschedule_count,cancelled_by,cancelled_at,cancellation_reason,preferences,notes,created_at",
  appointment_events: "id,appointment_id,actor_id,actor_role,action,details,created_at",
  property_status_requests:
    "id,property_id,seller_id,request_type,reason,status,created_at,reviewed_at,reviewed_by,review_note",
  activity_logs:
    "id,actor_id,actor_email,entity_type,entity_id,entity_ref,action,details,created_at",
  site_visits: "id,ref_code,name,phone,email",
  photo_shoots: "id,ref_code,application_id,contact_name,contact_phone,charge,payment_status",
};
type Table = keyof typeof columns;
const operationsColumns = {
  owner_service_requests:
    "id,owner_id,property_id,service_code,status,quoted_fee_paise,created_at,updated_at",
  owner_photoshoot_charges:
    "appointment_id,shoot_id,base_paise,travel_paise,offered_at,accepted_at,submitted_at,state,verified_at",
  managed_visit_rebookings: "id,appointment_id,requested_at,cancelled_at,policy,prior_slot",
  managed_visit_payment_transfers: "acceptance_id,payment_acceptance_id,transferred_at",
  managed_visit_requests: "appointment_id,quote_status,quoted_fee_paise,created_at",
  managed_visit_stops:
    "appointment_id,position,property_reference,listing_title,locality,access_status,access_slot",
  managed_visit_payments:
    "acceptance_id,appointment_id,amount_paise,deadline,state,submitted_at,received_at,verified_at",
  managed_visit_refunds:
    "payment_acceptance_id,amount_paise,reason,status,requested_at,completed_at",
  guided_visit_details:
    "appointment_id,assessment,follow_up_date,notes,actual_response,response_comment,updated_at",
  managed_visit_outcomes:
    "appointment_id,cancelled_at,cancellation_source,cancellation_reason,policy_outcome,travel_started_at",
  brokerage_settlements:
    "id,reference,property_reference,seeker_id,transaction_kind,final_value_paise,base_rent_paise,owner_fee_paise,seeker_fee_paise,adjustment_paise,excess_adjustment_paise,closed_at,concierge_deal_id",
  brokerage_receipts: "id,settlement_id,payer,amount_paise,received_at,recorded_at",
  concierge_contacts:
    "id,account_id,owner_contact_id,contact_via,verified_at,created_at,updated_at",
  concierge_requirements: "id,reference,contact_id,source,status,created_at,updated_at",
  concierge_collections:
    "id,requirement_id,version,expires_at,revoked_at,opened_at,manually_shared_at,created_at",
  concierge_collection_properties: "collection_id,property_id,position,snapshot_title",
  concierge_visit_selections:
    "id,requirement_id,collection_id,appointment_id,preferred_date,preferred_time,created_at",
  concierge_stop_outcomes: "id,appointment_id,property_id,position,outcome,recorded_at",
  concierge_visit_feedback: "id,stop_id,requirement_id,response,created_at,updated_at",
  concierge_token_brokerage_receipts: "id,deal_id,payer,amount_paise",
  concierge_token_refund_reviews: "deal_id,party,approved_refund_paise,refunded_at",
  concierge_deals:
    "id,reference,requirement_id,property_id,property_reference,transaction_kind,final_value_paise,owner_fee_paise,seeker_fee_paise,status,created_at,updated_at,brokerage_stage,token_confirmed_at,post_closure_cancelled_at,brokerage_policy_version,cancellation_responsibility",
  concierge_listing_reviews:
    "id,property_id,owner_contact_id,version,status,expires_at,revoked_at,responded_at,created_at",
  concierge_service_requests:
    "id,reference,contact_id,source,location,property_id,preferred_date,created_at",
  concierge_service_receipts: "id,quote_id,amount_paise,state,payment_id,created_at,checked_at",
  concierge_service_quotes: "id,line_id,version,fee_paise,status,created_at,responded_at",
  brokerage_visit_adjustments:
    "payment_acceptance_id,settlement_id,eligible_fee_paise,applied_paise",
};
type OperationsTable = keyof typeof operationsColumns;
type Snapshot = Record<Table, Row[]> & Partial<Record<OperationsTable, Row[]>>;
const extraPropertyColumns =
  "listing_terms,facing,parking,maintenance,deposit,possession_status,furnishing,floor_number,total_floors,property_age,private_pricing";

async function read(table: Table | OperationsTable) {
  const aliases = { ...columns, ...operationsColumns };
  const projection = aliases[table];
  const rows: Row[] = [];
  for (;;) {
    let query = (supabaseAdmin as unknown as SupabaseClient)
      .from(table)
      .select(
        table === "properties"
          ? projection + "," + extraPropertyColumns
          : table === "appointments"
            ? projection + ",guided_group_id"
            : projection,
      )
      .order(projection.split(",")[0]!);
    if (table === "managed_visit_stops") query = query.order("position");
    if (table === "concierge_collection_properties") query = query.order("property_id");
    if (table === "concierge_token_refund_reviews") query = query.order("party");
    const { data, error } = await query.range(rows.length, rows.length + 499);
    if (error || !data) throw Error("Database read failed");
    rows.push(...(data as unknown as Row[]));
    if (data.length < 500) return rows;
  }
}

export function workbooks(db: Snapshot) {
  const staff = new Set(db.user_roles.map((r) => r["user_id"]));
  const index = (rows: Row[]) => new Map(rows.map((r) => [r["id"], r]));
  const properties = index(db.properties),
    visits = index(db.site_visits),
    shoots = index(db.photo_shoots);
  function grid(
    table: Table,
    rows = db[table],
    extra: string[] = [],
    append?: (row: Row) => (Row[string] | undefined)[],
  ) {
    const fields = columns[table].split(",");
    return [
      [...fields, ...extra],
      ...rows.map((r) => [...fields.map((k) => r[k]), ...(append?.(r) ?? [])]),
    ];
  }
  const exportedOperations = (table: OperationsTable) => {
    const fields = operationsColumns[table].split(",");
    return [fields, ...(db[table] ?? []).map((row) => fields.map((field) => row[field]))];
  };
  const dealCancellation = new Map(
    (db.concierge_deals ?? []).map((row) => [row["id"], row["post_closure_cancelled_at"]]),
  );
  const settlementFields = operationsColumns.brokerage_settlements.split(",");
  const settlementRows = [
    [...settlementFields, "post_closure_cancelled_at"],
    ...(db.brokerage_settlements ?? []).map((row) => [
      ...settlementFields.map((field) => row[field]),
      dealCancellation.get(row["concierge_deal_id"] ?? null) ?? null,
    ]),
  ];
  // One deal summary, carrying closure receipts instead of duplicating token receipts.
  const dealFields = operationsColumns.concierge_deals.split(",");
  const dealFinanceFields = [
    "owner_gross_received_paise",
    "seeker_gross_received_paise",
    "owner_refund_paid_paise",
    "seeker_refund_paid_paise",
    "owner_net_received_paise",
    "seeker_net_received_paise",
  ];
  const dealRows = [
    [...dealFields, ...dealFinanceFields],
    ...(db.concierge_deals ?? []).map((row) => {
      const id = row["id"];
      const settlementIds = new Set(
        (db.brokerage_settlements ?? [])
          .filter((b) => b["concierge_deal_id"] === id)
          .map((b) => b["id"]),
      );
      const gross = (party: string) =>
        settlementIds.size
          ? (db.brokerage_receipts ?? [])
              .filter((r) => settlementIds.has(r["settlement_id"]) && r["payer"] === party)
              .reduce((sum, r) => sum + Number(r["amount_paise"] ?? 0), 0)
          : (db.concierge_token_brokerage_receipts ?? [])
              .filter((r) => r["deal_id"] === id && r["payer"] === party)
              .reduce((sum, r) => sum + Number(r["amount_paise"] ?? 0), 0);
      const refund = (party: string) =>
        (db.concierge_token_refund_reviews ?? [])
          .filter((r) => r["deal_id"] === id && r["party"] === party && r["refunded_at"])
          .reduce((sum, r) => sum + Number(r["approved_refund_paise"] ?? 0), 0);
      const o = gross("owner"),
        k = gross("seeker"),
        or = refund("owner"),
        kr = refund("seeker");
      return [...dealFields.map((field) => row[field]), o, k, or, kr, o - or, k - kr];
    }),
  ];
  const collectionProperties = [
    ["id", "collection_id", "property_id", "position", "snapshot_title"],
    ...(db.concierge_collection_properties ?? []).map((row) => [
      String(row["collection_id"]) + ":" + String(row["property_id"]),
      row["collection_id"],
      row["property_id"],
      row["position"],
      row["snapshot_title"],
    ]),
  ];
  const tourStops = new Map<Row[string], Set<Row[string]>>();
  for (const stop of db.managed_visit_stops ?? []) {
    const appointment = stop["appointment_id"];
    const reference = stop["property_reference"];
    if (appointment == null || reference == null) continue;
    const codes = tourStops.get(appointment) ?? new Set<Row[string]>();
    codes.add(reference);
    tourStops.set(appointment, codes);
  }
  const guidedDetails = new Map(
    (db.guided_visit_details ?? []).map((r) => [r["appointment_id"], r]),
  );
  const skipped = new Set(
    db.appointment_events
      .filter((r) => r["action"] === "guided_visit_skip")
      .map((r) => r["appointment_id"]),
  );
  const code = (r: Row) =>
    r["property_ref"] || properties.get(r["property_id"])?.["ref_code"] || null;
  const appointments = (visit: boolean) =>
    grid(
      "appointments",
      db.appointments.filter((r) =>
        visit ? r["kind"] === "visit" : r["kind"] === "shoot" || r["kind"] === "assistance",
      ),
      [
        "property_code",
        "request_code",
        "contact",
        "phone",
        ...(visit
          ? [
              "email",
              "guided_group_id",
              "attendance",
              "admin_assessment",
              "customer_response",
              "follow_up_date",
              "guided_visit_notes",
              "response_note",
              "next_action",
            ]
          : ["application_id", "charge", "payment_status"]),
      ],
      (r) => {
        const a = visit ? visits.get(r["visit_id"]) : shoots.get(r["shoot_id"]);
        const detail = guidedDetails.get(r["id"]);
        return [
          code(r),
          a?.["ref_code"],
          a?.["name"] ?? a?.["contact_name"],
          a?.["phone"] ?? a?.["contact_phone"],
          ...(visit
            ? [
                a?.["email"],
                r["guided_group_id"],
                skipped.has(r["id"])
                  ? "skipped"
                  : r["status"] === "completed"
                    ? "visited"
                    : r["status"] === "no_show"
                      ? "no_show"
                      : r["status"] === "cancelled"
                        ? "cancelled"
                        : null,
                detail?.["assessment"],
                detail?.["actual_response"],
                detail?.["follow_up_date"],
                detail?.["notes"],
                detail?.["response_comment"],
                detail?.["follow_up_date"]
                  ? "Follow up"
                  : detail?.["actual_response"] === "not_interested"
                    ? "Suggest similar properties"
                    : detail?.["actual_response"] === "interested"
                      ? "Discuss next steps"
                      : r["status"] === "completed"
                        ? "Record seeker response"
                        : null,
              ]
            : [a?.["application_id"], a?.["charge"], a?.["payment_status"]]),
        ];
      },
    );
  return [
    {
      Sellers: grid(
        "seller_profiles",
        db.seller_profiles.filter((r) => !staff.has(r["user_id"])),
      ),
      Contacts: grid(
        "seller_contacts",
        db.seller_contacts.filter((r) => !staff.has(r["auth_user_id"])),
      ),
      Properties: grid(
        "properties",
        db.properties,
        [
          "facing",
          "parking",
          "maintenance",
          "deposit",
          "possession_status",
          ...rentalUseKeys,
          "maximum_occupants",
          "occupancy",
          "vastu",
          ...specificationKeys,
          "furnishing",
          "floor_number",
          "total_floors",
          "property_age",
          "owner_declarations_recorded",
          "owner_document_follow_up_count",
        ],
        (row) => {
          const { values } = readTerms(row);
          return [
            row["facing"],
            row["parking"],
            row["maintenance"],
            row["deposit"],
            row["possession_status"],
            ...rentalUseKeys.map((key) => values[key]),
            values["maximum_occupants"],
            values["occupancy"]?.split("|").join(", "),
            values["vastu"],
            ...specificationKeys.map((key) => values[key]),
            row["furnishing"],
            row["floor_number"],
            row["total_floors"],
            row["property_age"],
            documentKeys.filter((key) => values["doc_" + key]).length,
            documentKeys.filter((key) => ["No", "Not sure"].includes(values["doc_" + key] ?? ""))
              .length,
          ];
        },
      ),
      Applications: grid("seller_applications", db.seller_applications, ["property_code"], (r) => [
        code(r),
      ]),
      Assistance: appointments(false),
      "Concierge Listing Reviews": exportedOperations("concierge_listing_reviews"),
      "Concierge Service Requests": exportedOperations("concierge_service_requests"),
      "Concierge Service Quotes": exportedOperations("concierge_service_quotes"),
      "Concierge Service Receipts": exportedOperations("concierge_service_receipts"),
      "Service Enquiries": exportedOperations("owner_service_requests"),
      "Photoshoot Charges": exportedOperations("owner_photoshoot_charges"),
      "Status Requests": grid("property_status_requests"),
      "Activity History": grid(
        "activity_logs",
        db.activity_logs.filter((r) =>
          ["properties", "seller_applications", "photo_shoots"].includes(String(r["entity_type"])),
        ),
      ),
      "Appointment History": grid("appointment_events", db.appointment_events),
    },
    {
      Buyers: grid(
        "buyer_profiles",
        db.buyer_profiles.filter((r) => !staff.has(r["user_id"])),
      ),
      Leads: grid(
        "enquiries",
        db.enquiries,
        ["property_code", "title", "property_type", "locality", "price", "visit_status"],
        (r) => {
          const p = properties.get(r["property_id"]);
          const linked = db.appointments.filter(
            (a) =>
              a["kind"] === "visit" &&
              (a["property_id"] === r["property_id"] ||
                (!!code(r) && tourStops.get(a["id"] ?? null)?.has(code(r)))) &&
              r["buyer_id"] &&
              a["buyer"] === r["buyer_id"],
          );
          return [
            code(r),
            p?.["title"],
            p?.["property_type"],
            p?.["locality"],
            p?.["price"],
            linked.map((a) => a["status"]).join(", "),
          ];
        },
      ),
      Visits: appointments(true),
      "Concierge Contacts": exportedOperations("concierge_contacts"),
      "Concierge Requirements": exportedOperations("concierge_requirements"),
      "Concierge Collections": exportedOperations("concierge_collections"),
      "Concierge Collection Properties": collectionProperties,
      "Concierge Visit Selections": exportedOperations("concierge_visit_selections"),
      "Concierge Stop Outcomes": exportedOperations("concierge_stop_outcomes"),
      "Concierge Visit Feedback": exportedOperations("concierge_visit_feedback"),
      "Concierge Deals": dealRows,
      "Visit Bookings": exportedOperations("managed_visit_requests"),
      "Tour Stops": exportedOperations("managed_visit_stops"),
      "Visit Payments": exportedOperations("managed_visit_payments"),
      "Visit Refunds": exportedOperations("managed_visit_refunds"),
      "Visit Outcomes": exportedOperations("managed_visit_outcomes"),
      "Visit Rebookings": exportedOperations("managed_visit_rebookings"),
      "Payment Transfers": exportedOperations("managed_visit_payment_transfers"),
      "Brokerage Settlements": settlementRows,
      "Brokerage Receipts": exportedOperations("brokerage_receipts"),
      "Visit Fee Adjustments": exportedOperations("brokerage_visit_adjustments"),
      "Appointment History": grid(
        "appointment_events",
        db.appointment_events.filter((r) =>
          db.appointments.some((a) => a["id"] === r["appointment_id"] && a["kind"] === "visit"),
        ),
      ),
      "Activity History": grid(
        "activity_logs",
        db.activity_logs.filter((r) =>
          ["enquiries", "site_visits"].includes(String(r["entity_type"])),
        ),
      ),
    },
  ] as const;
}

const productionWorkbookAudience =
  "107930473458-6as4f3nj11pi9ta6v071ujia6jhch500.apps.googleusercontent.com";

export function workbookExportTarget(env: NodeJS.ProcessEnv) {
  if (env["VERCEL_ENV"] === "production") {
    return {
      mode: "production",
      audience: env["NIMRA_SCRIPT_CLIENT_ID"] || productionWorkbookAudience,
      email: "azarshaikh48@gmail.com",
    };
  }
  const audience = env["NIMRA_STAGING_SCRIPT_CLIENT_ID"];
  const email = env["NIMRA_STAGING_WORKBOOK_OWNER"];
  const staging = env["NIMRA_STAGING_SUPABASE_PROJECT"];
  if (
    env["VERCEL_ENV"] !== "preview" ||
    !audience ||
    audience === productionWorkbookAudience ||
    audience === env["NIMRA_SCRIPT_CLIENT_ID"] ||
    !email ||
    !staging ||
    !/^[a-z0-9]{20}$/.test(staging) ||
    staging === "lrljotblgtcwdsscvbya" ||
    env["SUPABASE_URL"]?.replace(/\/$/, "") !== `https://${staging}.supabase.co`
  )
    return null;
  return { mode: "staging", audience, email };
}

export async function workbookExport(request: Request) {
  const target = workbookExportTarget(process.env);
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  const deny = () => new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST" || !token || !target) return deny();
  const { audience, email, mode } = target;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: ["accounts.google.com", "https://accounts.google.com"],
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "sub", "iat"],
    });
    if (
      payload["email"] !== email ||
      payload["email_verified"] !== true ||
      payload.aud !== audience
    )
      return deny();
  } catch {
    return deny();
  }
  try {
    const pairs = await Promise.all(
      (Object.keys({ ...columns, ...operationsColumns }) as (Table | OperationsTable)[]).map(
        async (t) => [t, await read(t)],
      ),
    );
    return Response.json(workbooks(Object.fromEntries(pairs) as Snapshot), {
      headers: { "Cache-Control": "private, no-store", "X-Nimra-Workbook-Environment": mode },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
