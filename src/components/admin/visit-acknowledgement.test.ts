import { describe, it, expect } from "vitest";
import { acknowledgementLedgerSchema } from "./owner-acknowledgement";
import {
  visitAcknowledgementDraft,
  visitAcknowledgementLinks,
  type VisitAcknowledgementContext,
} from "./visit-acknowledgement";
const row: VisitAcknowledgementContext = {
  id: "visit-1",
  reference: "SV-1",
  property_title: "Apartment",
  locality: "Dhanori",
  seeker_name: "Asha",
  seeker_email: "seeker@example.com",
  seeker_phone: "+919999999999",
  starts_at: "2027-01-05T05:30:00Z",
  ends_at: "2027-01-05T06:00:00Z",
  status: "requested",
};
const acceptance = {
  id: "acc",
  record_kind: "visit",
  record_id: row.id,
  action: "guided_visit_request",
  version: "2027-01-02-v1",
  accepted_at: "2027-01-02T12:00:00Z",
  actor_id: "seeker-id",
  actor_role: "seeker",
  source: "website",
  assisted: false,
};
describe("Seeker visit acknowledgement", () => {
  it("distinguishes received, confirmed and completed status with actual time and fees", () => {
    const requested = visitAcknowledgementDraft(row, [])!;
    expect(requested.subject).toContain("Visit request received");
    expect(requested.body).toContain("requested time");
    expect(requested.body).toContain("confirm availability");
    expect(requested.body).not.toContain("is confirmed.");
    const confirmed = visitAcknowledgementDraft({ ...row, status: "scheduled" }, [])!;
    expect(confirmed.body).toContain("is confirmed.");
    expect(confirmed.body).toContain("11:00");
    expect(confirmed.body).toContain("11:30");
    expect(confirmed.body).toContain("Guided visits are completely free");
    expect(confirmed.body).toContain("token-payment stage");
    expect(confirmed.body).toContain("15%");
    expect(confirmed.body).toContain("1% from each party at ₹1 crore or above");
    expect(confirmed.body).toContain("85%");
    expect(confirmed.body).toContain("https://nimraproperties.vercel.app/terms");
    expect(visitAcknowledgementDraft({ ...row, status: "completed" }, [])!.body).toContain(
      "visit is completed",
    );
    expect(visitAcknowledgementDraft({ ...row, status: "cancelled" }, [])).toBeNull();
    expect(visitAcknowledgementDraft({ ...row, status: "no_show" }, [])).toBeNull();
  });
  it("only references actual exact visit consent and distinguishes staff attestation", () => {
    const consent = acknowledgementLedgerSchema.parse([acceptance]);
    expect(visitAcknowledgementDraft(row, consent)!.body).toContain("version 2027-01-02-v1");
    const earlier = acknowledgementLedgerSchema.parse([
      { ...acceptance, version: "historical-v0" },
    ]);
    expect(visitAcknowledgementDraft(row, earlier)!.body).toContain("earlier version only");
    const other = acknowledgementLedgerSchema.parse([{ ...acceptance, record_id: "other" }]);
    expect(visitAcknowledgementDraft(row, other)!.body).not.toContain("acceptance of Nimra");
    const wrongAction = acknowledgementLedgerSchema.parse([
      { ...acceptance, action: "property_listing_submit" },
    ]);
    expect(visitAcknowledgementDraft(row, wrongAction)!.body).not.toContain("acceptance of Nimra");
    const assisted = acknowledgementLedgerSchema.parse([
      {
        ...acceptance,
        actor_id: "admin",
        actor_role: "admin_attestation",
        source: "phone",
        assisted: true,
      },
    ]);
    expect(visitAcknowledgementDraft(row, assisted)!.body).toContain(
      "Nimra recorded the stated agreement",
    );
    expect(visitAcknowledgementDraft(row, assisted)!.body).not.toContain("You acknowledged");
  });
  it("generates matching manual drafts and refuses invalid destinations", () => {
    const draft = visitAcknowledgementDraft(row, [])!;
    const links = visitAcknowledgementLinks(row, [])!;
    const mail = new URL(links.gmail!);
    expect(mail.searchParams.get("to")).toBe(row.seeker_email);
    expect(mail.searchParams.get("authuser")).toBe("nimra.properties09@gmail.com");
    expect(mail.searchParams.get("body")).toBe(draft.body);
    const whatsapp = new URL(links.whatsapp!);
    expect(whatsapp.pathname).toBe("/919999999999");
    expect(whatsapp.searchParams.get("text")).toBe(draft.body);
    expect(
      visitAcknowledgementLinks({ ...row, seeker_email: "invalid", seeker_phone: null }, []),
    ).toEqual({ gmail: null, mailto: null, whatsapp: null });
  });
});
