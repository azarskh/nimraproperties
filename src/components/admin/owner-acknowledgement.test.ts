import { describe, it, expect } from "vitest";
import {
  actualConsent,
  acknowledgementLedgerSchema,
  ownerAcknowledgementDraft,
  ownerAcknowledgementLinks,
  type OwnerListingContext,
} from "./owner-acknowledgement";
const context: OwnerListingContext = {
  recordKind: "property_application",
  recordId: "app1",
  relatedApplicationId: null,
  ownerUserId: "owner1",
  name: "Asha",
  title: "Apartment",
  reference: "NP-2027-0001",
  status: "pending_review",
  isProperty: false,
  deleted: false,
};
const row = {
  id: "acceptance",
  record_kind: "property_application",
  record_id: "app1",
  action: "property_listing_submit",
  version: "2027-01-02-v1",
  accepted_at: "2027-01-02T12:00:00Z",
  actor_id: "owner1",
  actor_role: "owner",
  source: "website",
  assisted: false,
  subject_owner_contact_id: "contact1",
  subject_owner_user_id: "owner1",
  subject_matches_current_owner: true,
};
describe("Owner acknowledgement draft", () => {
  it("reflects the actual ledger acceptance and transparent fee policy, without claiming publication before approval", () => {
    const ledger = acknowledgementLedgerSchema.parse([row]);
    const draft = ownerAcknowledgementDraft(context, ledger);
    expect(draft.subject).toContain("NP-2027-0001");
    expect(draft.body).toContain("Hello Asha");
    expect(draft.body).toContain("review it before publication");
    expect(draft.body).toContain(
      "You acknowledged Nimra Terms & Conditions (version 2027-01-02-v1) on 2 Jan 2027",
    );
    expect(draft.body).toContain("2% from the Owner and 2% from the Seeker");
    expect(draft.body).toContain("token-payment stage");
    expect(draft.body).toContain("1.70%");
    expect(draft.body).toContain("two-thirds");
    const earlier = acknowledgementLedgerSchema.parse([{ ...row, version: "historical-v0" }]);
    expect(ownerAcknowledgementDraft(context, earlier).body).toContain("earlier version only");
    expect(ownerAcknowledgementDraft(context, earlier).body).toContain(
      "Current Terms & Conditions",
    );
    expect(draft.body).toContain("Owner ₹0");
    expect(draft.body).toContain("https://nimraproperties.vercel.app/terms");
    expect(draft.body).not.toContain("published on Nimra Properties");
  });
  it("never claims consent without attributable acknowledgement and distinguishes staff attestation and publication", () => {
    const oldOwner = acknowledgementLedgerSchema.parse([{ ...row, actor_id: "oldOwner" }]);
    expect(actualConsent(oldOwner, context)).toBeUndefined();
    expect(ownerAcknowledgementDraft(context, oldOwner).body).not.toContain("You acknowledged");
    const staff = acknowledgementLedgerSchema.parse([
      {
        ...row,
        action: "owner_listing_terms_attested",
        actor_id: "admin",
        actor_role: "admin_attestation",
        source: "phone",
        assisted: true,
      },
    ]);
    const published = ownerAcknowledgementDraft(
      { ...context, status: "published", isProperty: true },
      staff,
    );
    expect(published.body).toContain("Nimra recorded your stated agreement");
    expect(published.body).not.toContain("You acknowledged");
    expect(published.body).toContain("Your listing is published");
    const inactive = ownerAcknowledgementDraft(
      { ...context, status: "published", isProperty: true, deleted: true },
      [],
    );
    expect(inactive.body).toContain("not visible");
    expect(inactive.body).not.toContain("Your listing is published");
  });
  it("only attributes a guest private-link acceptance to the confirmed current Owner review", () => {
    const guest = acknowledgementLedgerSchema.parse([
      {
        ...row,
        actor_id: null,
        actor_role: "guest",
        source: "private_link",
        record_kind: "owner_review",
        record_id: "review-a",
        action: "owner_review_submit",
      },
    ]);
    expect(actualConsent(guest, context)).toBeUndefined();
    expect(
      actualConsent(guest, { ...context, verifiedOwnerReviewId: "other-review" }),
    ).toBeUndefined();
    expect(actualConsent(guest, { ...context, verifiedOwnerReviewId: "review-a" })).toBeDefined();
  });
  it("rejects stale or unverified Owner subjects even when an acceptance otherwise matches", () => {
    const staleOwner = acknowledgementLedgerSchema.parse([
      { ...row, subject_matches_current_owner: false },
    ]);
    expect(actualConsent(staleOwner, context)).toBeUndefined();
    expect(ownerAcknowledgementDraft(context, staleOwner).body).not.toContain("You acknowledged");
    const staleStaff = acknowledgementLedgerSchema.parse([
      {
        ...row,
        action: "owner_listing_terms_attested",
        actor_role: "admin_attestation",
        actor_id: "admin",
        source: "phone",
        assisted: true,
        subject_matches_current_owner: false,
      },
    ]);
    expect(actualConsent(staleStaff, context)).toBeUndefined();
    expect(ownerAcknowledgementDraft(context, staleStaff).body).not.toContain(
      "Nimra recorded your stated agreement",
    );
    const missing = acknowledgementLedgerSchema.parse([
      { ...row, subject_matches_current_owner: undefined },
    ]);
    expect(actualConsent(missing, context)).toBeUndefined();
    const staleReview = acknowledgementLedgerSchema.parse([
      {
        ...row,
        record_kind: "owner_review",
        record_id: "review-a",
        action: "owner_review_submit",
        actor_role: "guest",
        actor_id: null,
        source: "private_link",
        subject_matches_current_owner: false,
      },
    ]);
    expect(
      actualConsent(staleReview, { ...context, verifiedOwnerReviewId: "review-a" }),
    ).toBeUndefined();
  });
  it("generates addressed Gmail/WhatsApp drafts only for valid recipients, and preserves exact text", () => {
    const draft = ownerAcknowledgementDraft(context, []);
    const links = ownerAcknowledgementLinks("owner@example.com", "+919999999999", draft);
    const gmail = new URL(links.gmail!);
    expect(gmail.origin).toBe("https://mail.google.com");
    expect(gmail.searchParams.get("to")).toBe("owner@example.com");
    expect(gmail.searchParams.get("authuser")).toBe("nimra.properties09@gmail.com");
    expect(gmail.searchParams.get("body")).toBe(draft.body);
    expect(gmail.searchParams.get("su")).toBe(draft.subject);
    const wa = new URL(links.whatsapp!);
    expect(wa.pathname).toBe("/919999999999");
    expect(wa.searchParams.get("text")).toBe(draft.body);
    expect(links.mailto).toMatch(/^mailto:/);
    expect(ownerAcknowledgementLinks("bad\nemail", "invalid", draft)).toEqual({
      gmail: null,
      mailto: null,
      whatsapp: null,
    });
  });
});
