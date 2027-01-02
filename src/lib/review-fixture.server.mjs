// Synthetic, read-only role-review data. Never uses any Supabase URL or credentials.
import { createHmac } from "node:crypto";
const sign = (value) =>
  createHmac("sha256", "synthetic-fixture-account-signing-not-a-live-secret")
    .update(value)
    .digest("base64url");
const uid = "00000000-0000-4000-8000-000000000001",
  owner = "00000000-0000-4000-8000-000000000002",
  seeker = "00000000-0000-4000-8000-000000000003",
  dual = "00000000-0000-4000-8000-000000000004",
  dualPid = "00000000-0000-4000-8000-000000000104",
  draftPid = "00000000-0000-4000-8000-000000000105",
  dualReq = "00000000-0000-4000-8000-000000000204",
  dualOwnerVisit = "00000000-0000-4000-8000-000000000414",
  dualSeekerVisit = "00000000-0000-4000-8000-000000000415",
  pid = "00000000-0000-4000-8000-000000000101",
  reqid = "00000000-0000-4000-8000-000000000201",
  appId = "00000000-0000-4000-8000-000000000301",
  visit1 = "00000000-0000-4000-8000-000000000401",
  visit2 = "00000000-0000-4000-8000-000000000402",
  visit3 = "00000000-0000-4000-8000-000000000403";
const version = "2027-01-03-v3",
  fakeToken = "a".repeat(64),
  fakePass = "nimra-review-only",
  now = new Date().toISOString();
const knownTokens = new Set([fakeToken]);
const day = (n) =>
  new Date(Date.now() + n * 86400000).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const at = (n, time) => new Date(day(n) + "T" + time + ":00+05:30").toISOString();
const listings = [
  {
    id: pid,
    ref_code: "PR-QA-01",
    slug: "local-review-home",
    title: "Synthetic Review Example Apartment",
    category: "residential",
    purpose: "sell",
    property_type: "Apartment",
    bhk: "2 BHK",
    project_name: "Example Residency",
    description:
      "Synthetic synthetic review listing. This is not a real property available for sale.",
    city: "Pune",
    locality: "Dhanori",
    latitude: null,
    longitude: null,
    public_latitude: null,
    public_longitude: null,
    carpet_area: 750,
    builtup_area: 970,
    total_floors: 8,
    floor_number: 3,
    property_age: "3 years",
    parking: "Car",
    facing: "East",
    possession_status: "Ready",
    furnishing: "Unfurnished",
    price: 5000000,
    price_negotiable: true,
    listing_terms: {},
    maintenance: null,
    deposit: null,
    amenities: ["Lift", "Gym"],
    landmarks: [],
    photos: ["fixture/property.jpg"],
    photo_metadata: null,
    video_url: null,
    featured: true,
    interest_count: 0,
    published_at: now,
    created_at: now,
    status: "published",
  },
];
const base = {
  id: visit1,
  reference: "SV-REVIEW-1",
  property_id: pid,
  property_title: listings[0].title,
  property_reference: "PR-QA-01",
  property_slug: "local-review-home",
  property_image: "fixture/property.jpg",
  locality: "Dhanori, Pune",
  seeker_name: "Demo Seeker",
  seeker_phone: "+12025550101",
  seeker_email: "review-seeker@example.invalid",
  owner_name: "Demo Owner",
  owner_phone: "+12025550102",
  starts_at: at(1, "11:00"),
  ends_at: at(1, "11:30"),
  status: "scheduled",
  requirement_id: null,
  group_id: "00000000-0000-4000-8000-000000000405",
  group_capacity: 4,
  participant_count: 2,
  assessment: null,
  follow_up_date: null,
  notes: null,
  actual_response: null,
  response_comment: null,
  owner_access_confirmed: true,
  history: [],
};
let rows = [
  base,
  {
    ...base,
    id: visit2,
    reference: "SV-REVIEW-2",
    seeker_name: "Demo Seeker Two",
    seeker_phone: "+12025550103",
  },
  {
    ...base,
    id: visit3,
    reference: "SV-REVIEW-3",
    status: "completed",
    starts_at: at(-1, "11:00"),
    ends_at: at(-1, "11:30"),
    assessment: "follow_up_required",
    actual_response: "interested",
    follow_up_date: day(1),
    notes: "Review requested documents",
    history: [{ action: "guided_visit_complete", created_at: at(-1, "11:30"), details: {} }],
  },
];
rows.push({
  ...base,
  id: "00000000-0000-4000-8000-000000000404",
  reference: "SV-REVIEW-4",
  status: "requested",
  starts_at: at(2, "13:00"),
  ends_at: at(2, "13:30"),
  group_id: null,
  participant_count: 1,
  seeker_name: "Demo New Seeker",
  seeker_phone: "+12025550106",
  seeker_email: "review-new-seeker@example.invalid",
});
const application = {
  id: appId,
  ref_code: "APP-REVIEW-001",
  owner_user_id: owner,
  seller_contact_id: "00000000-0000-4000-8000-000000000501",
  owner_name: "Demo Owner",
  owner_email: "review-owner@example.invalid",
  owner_phone: "+12025550102",
  title: "Synthetic Review Listing",
  category: "residential",
  purpose: "sell",
  property_type: "Apartment",
  locality: "Dhanori",
  expected_price: 5000000,
  details: {
    description: "Synthetic synthetic review application.",
    city: "Pune",
    project_name: "Example Residency",
    carpet_area: 750,
    builtup_area: 970,
    bhk: "2 BHK",
  },
  status: "under_verification",
  photo_paths: ["fixture/property.jpg"],
  property_id: null,
  admin_notes: null,
  created_at: now,
  updated_at: now,
};
const service = {
  reference: "SR-REVIEW-2027-01",
  location: "Dhanori, Pune (synthetic example)",
  preferred_date: null,
  created_at: now,
  requester: { name: "Demo Owner", phone: "+12025550102" },
  admin_contact: {
    email: "review-service@example.invalid",
    id: reqid,
    reference: "SR-REVIEW-2027-01",
    location: "Dhanori, Pune (synthetic example)",
    source: "website",
    full_name: "Demo Owner",
    phone: "+12025550102",
    verified_at: now,
    contact_id: "00000000-0000-4000-8000-000000000601",
    contact_via: "whatsapp",
  },
  lines: [
    {
      id: "00000000-0000-4000-8000-000000000611",
      title: "Painting",
      request_notes: "Paint bedroom walls; example request.",
      inspection_state: "completed",
      inspection_instructions: "Sample inspection completed.",
      inspection_at: at(-2, "10:00"),
      inspected_at: at(-2, "10:30"),
      appointment_status: "requested",
      scheduled_at: null,
      work_started_at: null,
      quote: {
        id: "00000000-0000-4000-8000-000000000621",
        scope: "Bedroom wall preparation and two coats of paint, including materials.",
        amount: 1250000,
        version: 1,
        status: "offered",
        response: null,
        created_at: now,
        responded_at: null,
        payment_state: null,
        receipt: null,
      },
    },
    {
      id: "00000000-0000-4000-8000-000000000612",
      title: "Plumbing",
      request_notes: "Check a leaking kitchen tap.",
      inspection_state: "required",
      inspection_instructions:
        "A physical inspection is needed before the quotation can be prepared.",
      inspection_at: null,
      inspected_at: null,
      appointment_status: "requested",
      scheduled_at: null,
      work_started_at: null,
      quote: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000613",
      title: "Cleaning",
      request_notes: "Example completed deep cleaning.",
      inspection_state: "not_required",
      inspection_instructions: null,
      inspection_at: null,
      inspected_at: null,
      appointment_status: "completed",
      scheduled_at: at(-2, "11:00"),
      work_started_at: at(-2, "11:00"),
      quote: {
        id: "00000000-0000-4000-8000-000000000623",
        scope: "One full apartment deep cleaning visit.",
        amount: 250000,
        version: 1,
        status: "accepted",
        response: "accepted",
        created_at: at(-3, "11:00"),
        responded_at: at(-3, "12:00"),
        payment_state: "verified",
        receipt: {
          id: "00000000-0000-4000-8000-000000000631",
          amount: 250000,
          reference: "RECEIPT-REVIEW-01",
          verified_at: at(-2, "15:00"),
        },
      },
    },
  ],
};
const localEmailReplies = [];
service.lines.push({
  ...service.lines[2],
  id: "00000000-0000-4000-8000-000000000614",
  title: "Plumbing repair (scheduled)",
  request_notes: "Local example of a confirmed appointment.",
  appointment_status: "scheduled",
  scheduled_at: at(4, "11:00"),
  work_started_at: null,
  quote: {
    ...service.lines[2].quote,
    id: "00000000-0000-4000-8000-000000000624",
    scope: "Repair bathroom tap and fittings.",
    receipt: {
      ...service.lines[2].quote.receipt,
      id: "00000000-0000-4000-8000-000000000634",
      reference: "RECEIPT-REVIEW-02",
    },
  },
});
// Distinct service lifecycle states for the same fictional property.
const cancelledLineId = "00000000-0000-4000-8000-000000000616";
service.lines.push(
  {
    ...service.lines[2],
    id: "00000000-0000-4000-8000-000000000617",
    title: "Electrical repairs",
    request_notes: "Replace a faulty switch. Quote accepted; advance payment not verified.",
    appointment_status: "requested",
    scheduled_at: null,
    work_started_at: null,
    quote: {
      ...service.lines[2].quote,
      id: "00000000-0000-4000-8000-000000000627",
      scope: "Replace and check two wall switches.",
      amount: 150000,
      payment_state: null,
      receipt: null,
    },
  },
  {
    ...service.lines[2],
    id: cancelledLineId,
    title: "Maintenance",
    request_notes: "The service was cancelled before work; a full refund was approved.",
    appointment_status: "cancelled",
    scheduled_at: at(3, "11:00"),
    work_started_at: null,
    quote: {
      ...service.lines[2].quote,
      id: "00000000-0000-4000-8000-000000000626",
      scope: "Routine maintenance check and minor repair.",
      amount: 100000,
      receipt: {
        ...service.lines[2].quote.receipt,
        id: "00000000-0000-4000-8000-000000000636",
        amount: 100000,
        reference: "RECEIPT-REVIEW-03",
      },
    },
  },
);
const secondServiceId = "00000000-0000-4000-8000-000000000202";
const secondService = {
  ...service,
  reference: "SR-REVIEW-2027-02",
  admin_contact: {
    ...service.admin_contact,
    id: secondServiceId,
    reference: "SR-REVIEW-2027-02",
    source: "phone",
  },
  lines: [
    {
      ...service.lines[1],
      id: "00000000-0000-4000-8000-000000000618",
      title: "Property maintenance",
      request_notes: "A separate request for the same property to demonstrate grouped requests.",
      inspection_state: "not_required",
      inspection_instructions: null,
      quote: null,
    },
  ],
};
const audit = (id, kind = "appointment", assisted = false) => [
  {
    id: "00000000-0000-4000-8000-000000000701",
    record_kind: kind,
    record_id: id,
    action:
      kind === "property_application"
        ? "property_listing_submit"
        : kind === "service_quote"
          ? "service_quote_accept"
          : kind === "service_request"
            ? "service_request_submit"
            : "guided_visit_request",
    version,
    accepted_at: now,
    actor_id: assisted ? uid : kind === "property_application" ? owner : seeker,
    actor_role: assisted
      ? "admin_attestation"
      : kind === "property_application"
        ? "owner"
        : "seeker",
    source: assisted ? "phone" : "website",
    assisted,
    subject_matches_current_owner:
      kind === "property_application" || kind === "property" ? true : null,
    subject_owner_user_id: kind === "property_application" || kind === "property" ? owner : null,
    subject_owner_contact_id:
      kind === "property_application" || kind === "property"
        ? "00000000-0000-4000-8000-000000000501"
        : null,
    document_sha256: "e610145590cd356210bc9bd06f50a872e6be7db3e7fe24baad6cfab821350a87",
  },
];
const demoRequirement = "00000000-0000-4000-8000-000000000801",
  demoDealId = "00000000-0000-4000-8000-000000000811",
  cancelledDealId = "00000000-0000-4000-8000-000000000812";
const reqDemo = {
  id: demoRequirement,
  reference: "REQ-LOCAL-001",
  criteria: {
    purpose: "sell",
    property_types: ["Apartment"],
    locality: ["Dhanori"],
    budget_min: 4000000,
    budget_max: 6000000,
  },
  source: "phone",
  status: "follow_up",
  full_name: "Demo Seeker",
  phone: "+12025550101",
  email: "review-seeker@example.invalid",
  verified_at: now,
  contact_id: "00000000-0000-4000-8000-000000000802",
  contact_via: "whatsapp",
  created_at: now,
  updated_at: now,
  collection: null,
  visits: [],
};
const finance = (party, paid, review = null, retentionCap = 0) => ({
  party,
  fee: 10000000,
  paid,
  retention_cap: retentionCap,
  review,
});
let dealsDemo = [
  {
    id: demoDealId,
    reference: "DEAL-LOCAL-001",
    property_reference: "PR-QA-01",
    status: "agreement_recorded",
    agreement_version: version,
    brokerage_policy_version: version,
    owner_fee_paise: 10000000,
    seeker_fee_paise: 10000000,
    final_value_paise: 500000000,
    parties: ["owner", "seeker"],
    transaction_kind: "resale",
    brokerage_stage: "token",
    token_confirmed_at: now,
    token_evidence_reference: "LOCAL SAMPLE - written token receipt",
    owner_finance: finance("owner", 10000000),
    seeker_finance: finance("seeker", 0),
    owner_contact: {
      name: "Demo Owner",
      phone: "+12025550102",
      email: "review-owner@example.invalid",
    },
    seeker_contact: {
      name: "Demo Seeker",
      phone: "+12025550101",
      email: "review-seeker@example.invalid",
    },
  },
  {
    id: cancelledDealId,
    reference: "DEAL-LOCAL-002",
    property_reference: "PR-QA-01",
    status: "cancelled_after_closure",
    cancelled_after_closure_at: now,
    post_closure_cancellation_reason: "LOCAL ONLY - Owner cancelled without valid reason",
    cancellation_responsibility: "owner",
    agreement_version: version,
    brokerage_policy_version: version,
    owner_fee_paise: 10000000,
    seeker_fee_paise: 10000000,
    final_value_paise: 1000000000,
    parties: ["owner", "seeker"],
    transaction_kind: "resale",
    brokerage_stage: "token",
    token_confirmed_at: now,
    token_evidence_reference: "LOCAL SAMPLE - token record",
    owner_finance: finance(
      "owner",
      10000000,
      {
        retain: 1500000,
        refund: 8500000,
        refunded_at: null,
        category: "customer_cancelled",
      },
      1500000,
    ),
    seeker_finance: finance("seeker", 10000000, null),
    owner_contact: {
      name: "Demo Owner",
      phone: "+12025550102",
      email: "review-owner@example.invalid",
    },
    seeker_contact: {
      name: "Demo Seeker",
      phone: "+12025550101",
      email: "review-seeker@example.invalid",
    },
  },
];
// Deliberately distinct Owner and Seeker records tied to one synthetic login.
const dualListing = {
  ...listings[0], id: dualPid, ref_code: "PR-DUAL-OWNER-01", slug: "local-review-dual-home",
  title: "Synthetic Dual Account Owner Apartment", project_name: "Dual Owner Demo Residency",
  locality: "Viman Nagar", description: "Synthetic Owner listing belonging only to the dual review identity.",
};
const adminDraftReviewListing={...listings[0],id:draftPid,ref_code:"PR-REVIEW-DRAFT-01",slug:"local-review-assisted-draft",title:"Synthetic Assisted Listing (Corrections Requested)",status:"draft",featured:false,published_at:null,seller_user_id:owner,seller_contact_id:"00000000-0000-4000-8000-000000000501"};
const draftReview={id:"00000000-0000-4000-8000-000000000805",status:"changes_requested",version:1,revision:2,expires_at:at(14,"10:00"),revoked:false,recipient_changed:false,corrections:"Synthetic Owner requested the corrected carpet area before publication.",responded_at:now,stale:false,recoverable:false,owner_changes:{carpet_area:{before:700,after:750}}};
const dualOwnerRow = {
  ...base, id:dualOwnerVisit, reference:"VIS-DUAL-OWNER-01",property_id:dualPid,
  property_title:dualListing.title,property_reference:dualListing.ref_code,
  property_slug:dualListing.slug,locality:dualListing.locality,starts_at:at(2,"11:00"),ends_at:at(2,"11:30"),
  seeker_name:"Synthetic visiting Seeker",owner_name:"Dual Review Owner", requirement_id:null,
};
const dualSeekerRow = {
  ...base,id:dualSeekerVisit,reference:"VIS-DUAL-SEEKER-01",starts_at:at(3,"14:00"),ends_at:at(3,"14:30"),
  seeker_name:"Dual Review Seeker",owner_name:"Synthetic independent Owner",requirement_id:dualReq,
};
const dualOwnedRows = [dualOwnerRow];
const dualSoughtRows = [dualSeekerRow];
const dualNotices = {
  owner:[{id:"00000000-0000-4000-8000-000000000904",recipient_id:dual,entity_type:"owner_visit",entity_id:dualOwnerVisit,title:"Owner: visit scheduled for your dual account listing",read_at:null,created_at:now}],
  seeker:[{id:"00000000-0000-4000-8000-000000000905",recipient_id:dual,entity_type:"seeker_visit",entity_id:dualSeekerVisit,title:"Seeker: visit scheduled for your selected property",read_at:null,created_at:now}],
};
const membership = (actor, role) => !!actor && (actor.id === dual || actor.role === role);
const dualCalendarRows = (actor,role) => !actor || actor.id!==dual ? [] : role==="owner" ? dualOwnedRows : role==="seeker" ? dualSoughtRows : [];
const calendarRow = (r) => ({
 id:r.id,version:r.id,kind:"visit",reference:r.reference,title:r.property_title,status:r.status,start:r.starts_at,finish:r.ends_at,
 property:{reference:r.property_reference,title:r.property_title,locality:r.locality},
 buyerConfirmed:"confirmed",sellerConfirmed:"confirmed",payment:null,preferences:null,
});
const dualStop=(r)=>({appointment_id:r.id,position:1,reference:r.property_reference,title:r.property_title,locality:r.locality,
 admin_access:null,start:r.starts_at,finish:r.ends_at,access_status:"confirmed",access_version:r.id,status:r.status,
 duration_minutes:30,grouping_approved:true,free_guided_visit:true,meeting_point:"Synthetic public meeting point",meeting_map:null,fee_paise:0});
const users = {
  admin: { id: uid, email: "review.admin@nimra.test", role: "admin" },
  owner: { id: owner, email: "review.owner@nimra.test", role: "seller" },
  seeker: { id: seeker, email: "review.seeker@nimra.test", role: "buyer" },
  dual: {id:dual,email:"review.dual@nimra.test",role:"seller"},
};
const userObj = (u) => ({
  id: u.id,
  aud: "authenticated",
  role: "authenticated",
  email: u.email,
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: now,
});
function tokenFor(u) {
  const exp = Math.floor(Date.now() / 1000) + 7200,
    enc = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const raw =
    enc({ alg: "HS256", typ: "JWT" }) +
    "." +
    enc({ sub: u.id, exp, role: "authenticated", aud: "authenticated" });
  const sig = sign(raw);
  return {
    access_token: raw + "." + sig,
    refresh_token: "review-" + u.id + "." + sign(u.id),
    token_type: "bearer",
    expires_in: 7200,
    expires_at: exp,
    user: userObj(u),
  };
}
function who(req) {
  try {
    const t = (req.headers.authorization || "").replace(/^Bearer /, "");
    const [head, payload, sig] = t.split(".");
    if (sig !== sign(head + "." + payload)) return;
    const parsed = JSON.parse(Buffer.from(payload, "base64url"));
    if (parsed.exp < Date.now() / 1000) return;
    return Object.values(users).find((u) => u.id === parsed.sub);
  } catch {
    return undefined;
  }
}
const invited = {
  id: "00000000-0000-4000-8000-000000000801",
  kind: "blank_owner",
  reference: application.ref_code,
  recipient_name: "Demo Owner",
  recipient_phone: "+12025550102",
  status: "responded",
  created_at: at(-2, "10:00"),
  expires_at: at(14, "10:00"),
  shared_at: at(-2, "10:00"),
  opened_at: at(-2, "11:00"),
  submitted_at: now,
  followed_up_at: null,
  record_id: appId,
  contact_id: null,
  contact_verified: true,
  contact_via: "whatsapp",
};
let capacity = 4;
// Additional synthetic-only examples for the consolidated service and photoshoot queues.
// These objects are immutable example projections, not real or writable records.
const serviceCodes = ["painting", "plumbing", "cleaning", "plumbing", "electrical", "maintenance"];
const allServiceLines = [
  ...service.lines.map((line, index) => ({
    line,
    request: service,
    requestId: reqid,
    code: serviceCodes[index] ?? "maintenance",
  })),
  ...secondService.lines.map((line) => ({
    line,
    request: secondService,
    requestId: secondServiceId,
    code: "maintenance",
  })),
];
const earlierServiceId = "00000000-0000-4000-8000-000000000615";
const shootId = "00000000-0000-4000-8000-000000000901";
const demoServiceRecords = allServiceLines.map(({ line, requestId, code }) => ({
  id: line.id,
  concierge_request_id: requestId,
  service_code: code,
  status:
    line.appointment_status === "completed"
      ? "closed"
      : line.appointment_status === "cancelled"
        ? "cancelled"
        : line.quote
          ? "quoted"
          : "new",
  request_notes: line.request_notes,
  quoted_fee_paise: line.quote?.amount ?? null,
  response_notes: null,
  created_at: now,
  updated_at: now,
  owner_id: owner,
  property_id: pid,
}));
const legacyService = {
  id: earlierServiceId,
  concierge_request_id: null,
  service_code: "maintenance",
  status: "closed",
  request_notes: "Earlier synthetic listing assistance",
  quoted_fee_paise: null,
  response_notes: "Sample completed coordination.",
  created_at: at(-4, "10:00"),
  updated_at: at(-3, "11:00"),
  owner_id: owner,
  property_id: pid,
};
const demoCatalogue = [
  {
    code: "painting",
    title: "Painting",
    description: "Sample painting services",
    available: true,
    fee_paise: null,
  },
  {
    code: "plumbing",
    title: "Plumbing",
    description: "Sample plumbing services",
    available: true,
    fee_paise: null,
  },
  {
    code: "cleaning",
    title: "Cleaning",
    description: "Sample cleaning services",
    available: true,
    fee_paise: null,
  },
  {
    code: "electrical",
    title: "Electrical repairs",
    description: "Sample electrical repairs",
    available: true,
    fee_paise: null,
  },
  {
    code: "maintenance",
    title: "Maintenance",
    description: "Sample property assistance",
    available: true,
    fee_paise: null,
  },
  {
    code: "photography",
    title: "Professional photoshoot",
    description: "Sample photography",
    available: true,
    fee_paise: 99900,
  },
];
const demoAdditionalAppointments = [
  ...allServiceLines.map(({ line, request }, index) => ({
    id: line.id,
    kind: "assistance",
    title: listings[0].title,
    reference: request.reference + "-S" + (index + 1),
    status: line.appointment_status,
    service_status: demoServiceRecords[index].status,
    start: line.scheduled_at,
    finish: line.scheduled_at
      ? new Date(Date.parse(line.scheduled_at) + 1800000).toISOString()
      : null,
    owner: request.requester.name,
    buyer: null,
    locality: listings[0].locality,
    stops: null,
    property_id: pid,
    payment: line.quote?.payment_state === "verified" ? "paid" : "unpaid",
    created_at: now,
    updated_at: now,
  })),
  {
    id: earlierServiceId,
    kind: "assistance",
    title: "Earlier listing assistance",
    reference: "SA-REVIEW-001",
    status: "completed",
    service_status: "closed",
    start: at(-3, "11:00"),
    finish: at(-3, "11:30"),
    owner: "Demo Owner",
    buyer: null,
    locality: "Dhanori, Pune",
    stops: null,
    property_id: pid,
    payment: null,
    created_at: legacyService.created_at,
    updated_at: legacyService.updated_at,
  },
  {
    id: shootId,
    kind: "shoot",
    title: "Professional photoshoot - Example Residency",
    reference: "PS-REVIEW-001",
    status: "proposed",
    service_status: "requested",
    start: at(2, "14:00"),
    finish: at(2, "14:30"),
    owner: "Demo Owner",
    buyer: null,
    locality: "Dhanori, Pune",
    stops: null,
    property_id: pid,
    payment: "unpaid",
    created_at: now,
    updated_at: now,
  },
];
const readRpcs = new Set([
  "is_admin",
  "customer_kind",
  "customer_access",
  "calendar_items_for_role",
  "managed_visit_itinerary_for_role",
  "customer_notifications_for_role",
  "my_concierge_requirements",
  "concierge_requirement_status",
  "admin_appointment_register",
  "admin_visit_operations",
  "admin_guided_visit_capacity",
  "admin_shared_forms",
  "admin_listing_publication_consent",
  "admin_listing_application_origins",
  "admin_listing_publication_workflow",
  "admin_concierge_listing_status",
  "admin_nimra_terms",
  "admin_nimra_email_acknowledgements",
  "current_owner_review",
  "my_listings",
  "calendar_items",
  "guided_visit_slots",
  "service_cancellation_status",
  "open_concierge_service",
  "public_service_catalogue",
  "public_owner_services",
  "published_walkthrough_path",
  "admin_concierge_detail",
  "admin_concierge_matches",
  "admin_concierge_deals",
  "concierge_deal_terms",
  "admin_concierge_queue",
  "property_visit_quote",
  "property_visit_quotes",
  "admin_concierge_service_queue",
  "seeker_enquiry_history",
  "my_enquiries",
  "owner_portfolio_activity",
  "owner_workspace_agenda",
  "concierge_service_payment",
  "my_current_property_review",
  "managed_visit_itinerary",
  "owner_listing_terms",
  "owner_service_catalogue",
  "owner_service_records",
]);
export async function reviewFixtureFetch(request) {
  const u = new URL(request.url);
  const p = u.pathname.replace(/^\/__nimra_review/, "");
  const last = p.split("/").pop();
  const method = request.method;
  const req = { headers: Object.fromEntries(request.headers) };
  let body = {};
  if (method === "POST") {
    try {
      body = await request.json();
    } catch {}
  }
  const json = (x, status = 200, count = Array.isArray(x) ? x.length : 1) =>
    new Response(method === "HEAD" || status === 204 ? null : JSON.stringify(x), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Content-Range": count ? "0-" + (count - 1) + "/" + count : "*/0",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  const blocked = () =>
    json(
      {
        code: "synthetic_review_read_only",
        message:
          "This isolated synthetic review permits sign-in and inspection only. This action is unavailable; no record or message was changed.",
      },
      403,
    );
  const actor = who(req);
  if (
    p.startsWith("/storage/v1/") &&
    !p.includes("/object/sign/") &&
    !["GET", "HEAD"].includes(method)
  )
    return blocked();
  if (p === "/auth/v1/token") {
    const u = Object.values(users).find(
      (u) =>
        (u.email === body.email && body.password === fakePass) ||
        body.refresh_token === "review-" + u.id + "." + sign(u.id),
    );
    if (!u)
      return json(
        { code: "invalid_credentials", message: "Use the synthetic review account and password." },
        400,
      );
    return json(tokenFor(u));
  }
  if (p === "/auth/v1/user")
    return actor
      ? json(userObj(actor))
      : json({ code: "invalid_token", msg: "Local demo sign in required" }, 401);
  if (p === "/auth/v1/logout") return json(null, 204);
  if (p.startsWith("/auth/v1/"))
    return json(
      {
        code: "local_review_only",
        message: "This review fixture does not send real email or create accounts.",
      },
      400,
    );
  if (p.includes("/storage/v1/object/sign/property-photos/")) {
    if (method === "POST") {
      const objectPath = p.split("/property-photos/").pop();
      return json({
        signedURL: "/object/sign/property-photos/" + objectPath + "?token=local-fixture",
      });
    }
    return Response.redirect(new URL("/review-media/hero-home.jpg", request.url), 302);
  }
  if (p.endsWith("/storage/v1/object/sign/property-photos"))
    return json(
      (body.paths || []).map((p) => ({
        path: p,
        signedURL: "/object/sign/property-photos/" + p + "?token=local-fixture",
      })),
    );
  if (p.includes("/storage/v1/object/") && p.endsWith(".jpg")) {
    return Response.redirect(new URL("/review-media/hero-home.jpg", request.url), 302);
  }
  if (p.startsWith("/rest/v1/") && !p.includes("/rpc/") && !["GET", "HEAD"].includes(method))
    return blocked();
  if (p.startsWith("/rest/v1/rpc/") && !readRpcs.has(last)) return blocked();
  if (p.startsWith("/rest/v1/rpc/admin_") && actor?.role !== "admin")
    return json({ message: "Synthetic administrator sign-in required" }, 403);
  if (p === "/rest/v1/properties") {
    let list = [...listings,dualListing,...(actor?.role==="admin"?[adminDraftReviewListing]:[])];
    const statusFilter=u.searchParams.get("status");if(statusFilter?.startsWith("eq."))list=list.filter(x=>x.status===statusFilter.slice(3));
    const ids=u.searchParams.get("id");
    if(ids?.startsWith("eq."))list=list.filter(x=>x.id===ids.slice(3));
    if(ids?.startsWith("in.(")){const wanted=ids.slice(4,-1).split(",").map(x=>x.replaceAll('"',''));list=list.filter(x=>wanted.includes(x.id));}
    if (u.searchParams.get("slug")?.startsWith("eq."))
      list = list.filter((x) => x.slug === u.searchParams.get("slug").slice(3));
    if (actor?.role === "admin") list = list.map((x) => ({ ...x, owner_name: "Demo Owner" }));
    return json(
      req.headers.accept?.includes("vnd.pgrst.object") ? (list[0] ?? null) : list,
      200,
      list.length,
    );
  }
  if (
    p === "/rest/v1/seller_applications" &&
    !(actor?.role === "admin" || actor?.role === "seller")
  )
    return json([]);
  if (p === "/rest/v1/seller_applications") {
    if(actor?.id===dual) return json(req.headers.accept?.includes("vnd.pgrst.object")?null:[]);
    return json(req.headers.accept?.includes("vnd.pgrst.object") ? application : [application]);
  }
  if (p.endsWith("/seller_contacts") && !(actor?.role === "admin" || actor?.role === "seller"))
    return json(null);
  if (p.endsWith("/seller_contacts") && actor?.id===dual) return json(null);
  if (p.endsWith("/seller_contacts"))
    return json({
      auth_user_id: owner,
      full_name: "Demo Owner",
      email: users.owner.email,
      phone: "+12025550102",
      whatsapp: "+12025550102",
    });
  if (p.endsWith("/buyer_profiles") || p.endsWith("/seller_profiles")) {
    const userFilter = u.searchParams.get("user_id");
    const role = p.endsWith("/seller_profiles") ? "seller" : "buyer";
    const allowed = (user) => membership(user,role) && (actor?.role==="admin" || actor?.id===user.id);
    const profile = (recipient) => ({
      user_id:recipient.id,
      full_name:recipient.id===dual?(role==="seller"?"Dual Review Owner":"Dual Review Seeker"):(role==="buyer"?"Demo Seeker":"Demo Owner"),
      email:recipient.email,
      phone:recipient.id===dual?(role==="seller"?"+12025550114":"+12025550115"):(role==="seller"?"+12025550102":"+12025550101"),
      must_change_password:false,created_at:now,
    });
    if(userFilter?.startsWith("in.(")){
      const requested=userFilter.slice(4,-1).split(",").map(id=>id.replaceAll('"',""));
      return json(Object.values(users).filter(user=>requested.includes(user.id)&&allowed(user)).map(profile));
    }
    const queried=userFilter?.replace(/^eq\./,"");
    const recipient=queried?Object.values(users).find(user=>user.id===queried):actor;
    if(!recipient || !allowed(recipient))return json(null);
    return json(profile(recipient));
  }
  if(p.endsWith("/buyer_favourites")) return json(actor?.id===dual?[{property_id:pid}]:[]);
  if (p.endsWith("/user_roles"))
    return json(actor?.role === "admin" ? [{ user_id: uid, role: "admin" }] : []);
  switch (last) {
    case "is_admin":
      return json(actor?.role === "admin");
    case "customer_kind":
      return json(actor?.role || "guest");
    case "customer_access":
      return json({owner:membership(actor,"seller"),seeker:membership(actor,"buyer"),admin:actor?.role==="admin",locked:false,dual_enabled:actor?.id===dual});
    case "admin_appointment_register":
      return json([
        ...rows.map((r) => ({
          id: r.id,
          kind: "visit",
          title: r.property_title,
          reference: r.reference,
          start: r.starts_at,
          status: r.status,
          buyer: r.seeker_name,
          owner: r.owner_name,
          locality: r.locality,
          stops: 1,
          property_id: r.property_id,
          created_at: now,
          updated_at: now,
          free_guided_visit: true,
        })),
        ...demoAdditionalAppointments,
      ]);
    case "admin_visit_operations":
      return json(body.appointment ? rows.filter((r) => r.id === body.appointment) : rows);

    case "admin_guided_visit_capacity":
      if (body.capacity) return blocked();
      return json(capacity);
    case "admin_shared_forms":
      return json([invited]);
    case "admin_listing_publication_consent":
      return json(actor?.role === "admin" && [pid,dualPid].includes(body.property));
    case "admin_listing_application_origins":
      return json(Array.isArray(body.applications)&&body.applications.includes(appId)?{[appId]:"owner_submitted"}:{});
    case "admin_listing_publication_workflow":
      if(body.property===pid)return json({terms_ready:true,review_unresolved:false,has_review:false,review_has_changes:false,origin:"owner_submitted"});
      if(body.property===dualPid)return json({terms_ready:true,review_unresolved:false,has_review:true,review_has_changes:false,origin:"admin_assisted"});
      if(body.property===draftPid)return json({terms_ready:false,review_unresolved:true,has_review:true,review_has_changes:true,origin:"admin_assisted"});
      return json(null);
    case "admin_concierge_listing_status":
      return json(body.property===draftPid?draftReview:null);
    case "admin_nimra_terms":
      return json(actor?.role === "admin" ? audit(body.record_id, body.record_kind) : []);
    case "admin_nimra_email_acknowledgements":
      return json(
        actor?.role === "admin"
          ? localEmailReplies.filter((e) => body.acceptances.includes(e.acceptance_id))
          : [],
      );
    case "current_owner_review":
      return json(null);
    case "my_listings":
      return json(actor?.id===dual?[dualListing]:actor?.role === "seller" || actor?.role === "admin" ? listings : []);
    case "calendar_items_for_role":
      if(actor?.id!==dual || !["owner","seeker"].includes(body.p_role))return json({message:"Synthetic portal membership required"},403);
      return json(dualCalendarRows(actor,body.p_role).map(calendarRow));
    case "managed_visit_itinerary_for_role":
      if(actor?.id!==dual || !["owner","seeker"].includes(body.p_role))return json({message:"Synthetic portal membership required"},403);
      return json(dualCalendarRows(actor,body.p_role).filter(row=>!body.appointment||body.appointment===row.id).map(dualStop));
    case "customer_notifications_for_role":
      if(actor?.id!==dual || !["owner","seeker"].includes(body.p_role))return json({message:"Synthetic portal membership required"},403);
      return json(dualNotices[body.p_role]);
    case "my_concierge_requirements":
      return json(actor?.id===dual?[{id:dualReq,reference:"RQ-DUAL-SEEKER-01",status:"visit_requested"}]:[]);
    case "concierge_requirement_status":
      return json(actor?.id===dual&&body.requirement===dualReq?{id:dualReq,reference:"RQ-DUAL-SEEKER-01",status:"visit_requested",collection_id:null,visits:[{id:dualSeekerVisit,reference:dualSeekerRow.reference,status:"scheduled",starts_at:dualSeekerRow.starts_at}]}:null);
    case "calendar_items":
      if(actor?.id===dual)return json(dualOwnedRows.map(calendarRow));
      return json([
        ...(actor?.role === "admin" || actor?.role === "seller"
          ? rows
          : actor?.role === "buyer"
            ? [rows[0], rows[2]]
            : []
        ).map((r) => ({
          id: r.id,
          version: r.id,
          kind: "visit",
          reference: r.reference,
          title: r.property_title,
          status: r.status,
          start: r.starts_at,
          finish: r.ends_at,
          property: {
            reference: r.property_reference,
            title: r.property_title,
            locality: r.locality,
          },
          buyerConfirmed: "confirmed",
          sellerConfirmed: "confirmed",
          payment: null,
          preferences: null,
        })),
        ...(actor?.role === "admin"
          ? demoAdditionalAppointments
          : actor?.role === "seller"
            ? demoAdditionalAppointments.filter((a) => a.property_id === pid)
            : []
        ).map((a) => ({
          id: a.id,
          version: a.id,
          kind: a.kind,
          reference: a.reference,
          title: a.title,
          status: a.status,
          start: a.start,
          finish: a.finish,
          property: a.property_id
            ? {
                reference: listings[0].ref_code,
                title: listings[0].title,
                locality: listings[0].locality,
              }
            : null,
          buyerConfirmed: null,
          sellerConfirmed: a.status === "completed" ? "confirmed" : null,
          payment: a.payment,
          preferences: null,
        })),
      ]);
    case "guided_visit_slots":
      return json(
        ["11:00", "13:00", "16:00"].map((t) => ({
          time: t,
          starts_at: new Date((body.visit_date || day(1)) + "T" + t + ":00+05:30").toISOString(),
          places_remaining: 2,
        })),
      );

    case "service_cancellation_status":
      if(actor?.id===dual)return json(null);
      return actor?.role === "admin" ||
        actor?.role === "seller" ||
        (knownTokens.has(body.token) && service.lines.some((line) => line.id === body.line))
        ? json({
            applies: allServiceLines.some(
              ({ line }) => line.id === body.line && line.quote?.status === "accepted",
            ),
            review:
              body.line === cancelledLineId
                ? {
                    state: "approved",
                    eligible_full_refund: true,
                    refund_due_paise: 100000,
                    decision_note:
                      "Synthetic example: Nimra approved full refund; transfer not recorded.",
                    reason: "Service cancelled before work started.",
                    initiator: "nimra",
                    refund: null,
                  }
                : null,
          })
        : json(null);
    case "open_concierge_service": {
      if(actor?.id===dual)return json(null);
      const selected =
        body.request === reqid ? service : body.request === secondServiceId ? secondService : null;
      const authorized =
        actor?.role === "admin" ||
        actor?.role === "seller" ||
        (body.request === reqid && knownTokens.has(body.token));
      return selected && authorized
        ? json(actor?.role === "admin" ? selected : { ...selected, admin_contact: null })
        : json(null);
    }

    case "public_service_catalogue":
      return json([
        {
          code: "photography",
          title: "Professional photoshoot",
          description: "Property photography",
          fee_paise: null,
        },
        { code: "painting", title: "Painting", description: "Property painting", fee_paise: null },
        {
          code: "plumbing",
          title: "Plumbing",
          description: "Plumbing assistance",
          fee_paise: null,
        },
        { code: "cleaning", title: "Cleaning", description: "Property cleaning", fee_paise: null },
      ]);
    case "public_owner_services":
      return json([]);

    case "published_walkthrough_path":
      return json(null);
    case "seeker_enquiry_history":
    case "my_enquiries":
    case "managed_visit_itinerary":
      return json([]);
    case "owner_service_records": {
      if(actor?.id===dual)return json([]);
      const records =
        actor?.role === "admin"
          ? [...demoServiceRecords, legacyService]
          : actor?.role === "seller"
            ? [...demoServiceRecords, legacyService]
            : [];
      return json(body.appointment ? records.filter((r) => r.id === body.appointment) : records);
    }
    case "owner_service_catalogue":
      return json(actor?.role === "admin" || actor?.role === "seller" ? demoCatalogue : []);
    case "owner_workspace_agenda":
      if(actor?.id===dual)return json(dualOwnedRows.filter(r=>!body.property||body.property===r.property_id).map(r=>({id:r.id,kind:"visit",status:r.status,starts_at:r.starts_at,property_id:r.property_id,title:r.property_title})));
      return json(
        actor?.role === "seller"
          ? rows
              .filter(
                (r) =>
                  r.status === "scheduled" && (!body.property || body.property === r.property_id),
              )
              .map((r) => ({
                id: r.id,
                kind: "visit",
                status: r.status,
                starts_at: r.starts_at,
                property_id: r.property_id,
                title: r.property_title,
              }))
          : [],
      );
    case "concierge_service_payment": {
      const q = allServiceLines.find(({ line }) => line.quote?.id === body.quote)?.line.quote;
      return json(
        actor?.role === "admin" && q?.status === "accepted"
          ? {
              amount: q.amount,
              state: q.receipt ? "verified" : "awaiting_payment",
              id: q.receipt?.id ?? null,
              reference: q.receipt?.reference ?? null,
              proof: null,
              upi_id: null,
              name: "Synthetic review",
              note: q.receipt
                ? "Sample verified payment; no real payment made."
                : "Synthetic advance awaiting evidence. Review only; submissions are disabled.",
            }
          : null,
      );
    }
    case "owner_portfolio_activity":
      return json(actor?.id===dual?{[dualPid]:{views:5,completed_visits:0}}:actor?.role === "seller" ? { [pid]: { views: 12, completed_visits: 1 } } : {});
    case "my_current_property_review":
    case "owner_listing_terms":
      return json(null);
    case "admin_concierge_detail":
      return json(actor?.role === "admin" && body.requirement === demoRequirement ? reqDemo : null);
    case "admin_concierge_matches":
      return json([]);
    case "admin_concierge_deals":
      return json(actor?.role === "admin" && body.requirement === demoRequirement ? dealsDemo : []);
    case "concierge_deal_terms": {
      const d = dealsDemo.find((x) => x.id === body.deal);
      const role = actor?.role === "seller" ? "owner" : actor?.role === "buyer" ? "seeker" : null;
      if (!d || !role || actor?.id===dual) return json(null);
      return json({
        reference: d.reference,
        property_reference: d.property_reference,
        kind: d.transaction_kind,
        fee: role === "owner" ? d.owner_fee_paise : d.seeker_fee_paise,
        value: d.final_value_paise,
        version,
        terms:
          "SYNTHETIC ONLY. Both parties agree before separate token and brokerage payment. Sale brokerage is 2% each below INR 1 crore, and 1% each at INR 1 crore or above. For unjustified cancellation, retention is capped at 15% of actual brokerage paid by the responsible party only, subject to review and applicable law. Innocent parties receive a full refund.",
        status: d.status,
        role,
        accepted: true,
        brokerage_stage: "token",
        brokerage_policy_version: version,
        token_confirmed_at: d.token_confirmed_at,
        finance: role === "owner" ? d.owner_finance : d.seeker_finance,
      });
    }
    case "admin_concierge_queue":
      return json([reqDemo]);
    case "admin_concierge_service_queue":
      return json([service.admin_contact, secondService.admin_contact]);
    case "property_visit_quote":
      return json({ status: "priced", fee_paise: 0 });
    case "property_visit_quotes":
      return json({ [pid]: { status: "priced", fee_paise: 0 } });
    default:
      return p.startsWith("/rest/v1/rpc/")
        ? blocked()
        : p.startsWith("/rest/v1/") && ["GET", "HEAD"].includes(method)
          ? json([])
          : blocked();
  }
}
