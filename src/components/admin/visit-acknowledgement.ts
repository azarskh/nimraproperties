import { acknowledgementLedgerSchema, ownerAcknowledgementLinks } from "./owner-acknowledgement";
import type { z } from "zod";
import { productionOrigin } from "@/lib/production-url";
import { NIMRA_BROKERAGE, NIMRA_TERMS_PATH, NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
export type VisitAcknowledgementContext = {
  id: string;
  reference: string | null;
  property_title: string;
  locality: string | null;
  seeker_name: string | null;
  seeker_phone: string | null;
  seeker_email: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: string;
};
type Ledger = z.infer<typeof acknowledgementLedgerSchema>;
function clean(value: string | null) {
  return value?.replace(/[\r\n\t]+/g, " ").trim() ?? "";
}
function label(date: string | null, includeDate: boolean) {
  if (!date || !Number.isFinite(Date.parse(date))) return "";
  return new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    ...(includeDate ? { dateStyle: "medium" as const } : {}),
    timeStyle: "short",
  });
}
export function visitAcceptance(row: VisitAcknowledgementContext, ledger: Ledger) {
  return [...ledger]
    .filter(
      (entry) =>
        entry.record_kind === "visit" &&
        entry.record_id === row.id &&
        entry.action === "guided_visit_request" &&
        !!entry.version.trim() &&
        Number.isFinite(Date.parse(entry.accepted_at)) &&
        ((entry.assisted &&
          entry.actor_role === "admin_attestation" &&
          ["phone", "whatsapp"].includes(entry.source)) ||
          (!entry.assisted &&
            ["seeker", "guest"].includes(entry.actor_role) &&
            ["website", "private_link"].includes(entry.source))),
    )
    .sort((a, b) => Date.parse(b.accepted_at) - Date.parse(a.accepted_at))[0];
}
export function visitAcknowledgementDraft(
  row: VisitAcknowledgementContext,
  ledger: Ledger,
  compact = false,
) {
  if (!["requested", "scheduled", "completed"].includes(row.status)) return null;
  const name = clean(row.seeker_name) || "there";
  const ref = clean(row.reference);
  const title = clean(row.property_title) || "the property";
  const place = clean(row.locality);
  const start = label(row.starts_at, true),
    end = label(row.ends_at, false);
  const timing = start ? start + (end ? " – " + end : "") + " IST" : "";
  const kind =
    row.status === "requested"
      ? "Visit request received"
      : row.status === "scheduled"
        ? "Guided visit confirmed"
        : "Guided visit completed";
  const statusText =
    row.status === "requested"
      ? `We received your request for a free guided visit at ${title}${place ? ", " + place : ""}. ${timing ? "Your requested time is " + timing + ". " : ""}We will confirm availability and the appointment before you travel.`
      : row.status === "scheduled"
        ? `Your free guided visit at ${title}${place ? ", " + place : ""} is confirmed.${timing ? " Scheduled time: " + timing + "." : " Please contact us for the visit time."} A Nimra Properties representative will coordinate your visit. Please contact us for meeting instructions or if your availability changes.`
        : `Thank you for visiting ${title}${place ? ", " + place : ""} with Nimra Properties. Our records show this guided visit is completed. Please let us know whether you are interested, would like more information, or want to explore other properties.`;
  const acceptance = visitAcceptance(row, ledger);
  const consentText = acceptance
    ? acceptance.assisted
      ? `Nimra recorded the stated agreement to Terms & Conditions for this visit request (version ${clean(acceptance.version)}) on ${new Date(acceptance.accepted_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })}.`
      : `The acceptance of Nimra Terms & Conditions for this visit request (version ${clean(acceptance.version)}) was recorded on ${new Date(acceptance.accepted_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })}.`
    : "";
  const body = [
    `Hello ${name},`,
    statusText + (ref ? " Visit reference: " + ref + "." : ""),
    consentText,
    acceptance && acceptance.version !== NIMRA_TERMS_VERSION
      ? "The recorded acceptance applies to that earlier version only. The current policy below is provided for review, not a new acceptance."
      : "",
    compact
      ? `Guided visits are free. Current brokerage: sale ${NIMRA_BROKERAGE.salePercentEach}% each below ₹1 crore, or ${NIMRA_BROKERAGE.salePercentEachAtOrAboveThreshold}% each at ₹1 crore or above; rental Owner ₹0, Seeker one month’s base rent. Payable at the token stage after written agreement and approval of the deal summary. Review separate token and refund terms before paying.`
      : `Guided visits are completely free. Under the current policy, once both parties agree the transaction in writing and approve the deal summary and brokerage terms, brokerage is payable at the token-payment stage, before the transaction proceeds. It is separate from the property token, deposit, rent or purchase consideration payable directly between the parties. Sale – ${NIMRA_BROKERAGE.salePercentEach}% from each party below ₹1 crore, or ${NIMRA_BROKERAGE.salePercentEachAtOrAboveThreshold}% from each party at ₹1 crore or above; rental – Owner ₹0, Seeker one month's agreed base rent. For unjustified sale or rental cancellation by a paying party, up to 15% of their actual brokerage paid may be retained and at least 85% refunded; innocent paying parties receive a full refund. This is subject to review and applicable law, not automatic forfeiture. Review the deal summary and terms before paying.`,
    `Current Terms & Conditions (version ${NIMRA_TERMS_VERSION}): ${productionOrigin}${NIMRA_TERMS_PATH}`,
    compact
      ? "Please tell us if any details are incorrect."
      : "Please reply to acknowledge this confirmation or tell us if anything is incorrect.",
    "Thank you,\nNimra Properties",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: `Nimra Properties | ${kind}${ref ? " – " + ref : ""}`, body };
}
export function visitAcknowledgementLinks(
  row: VisitAcknowledgementContext,
  ledger: Ledger,
  compact = false,
) {
  const draft = visitAcknowledgementDraft(row, ledger, compact);
  return draft ? ownerAcknowledgementLinks(row.seeker_email, row.seeker_phone, draft) : null;
}
