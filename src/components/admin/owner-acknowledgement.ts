import { z } from "zod";
import { CONTACT } from "@/lib/constants";
import { NIMRA_BROKERAGE, NIMRA_TERMS_PATH, NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { productionOrigin } from "@/lib/production-url";
import { normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";

export const acknowledgementLedgerSchema = z.array(
  z.object({
    id: z.string(),
    record_kind: z.string(),
    record_id: z.string(),
    action: z.string(),
    version: z.string(),
    accepted_at: z.string(),
    actor_id: z.string().nullable(),
    actor_role: z.string(),
    source: z.string(),
    assisted: z.boolean(),
    subject_owner_contact_id: z.string().nullable().optional(),
    subject_owner_user_id: z.string().nullable().optional(),
    subject_matches_current_owner: z.boolean().nullable().optional(),
  }),
);
type LedgerRow = z.infer<typeof acknowledgementLedgerSchema>[number];
export type OwnerListingContext = {
  recordKind: "property" | "property_application";
  recordId: string;
  relatedApplicationId: string | null;
  ownerUserId: string | null;
  verifiedOwnerReviewId?: string | null;
  name: string;
  title: string;
  reference: string | null;
  status: string;
  isProperty: boolean;
  deleted: boolean;
};
const listingActions = new Set([
  "property_listing_submit",
  "property_listing_resubmit",
  "property_revision_submit",
  "owner_review_submit",
  "owner_listing_terms_attested",
]);
export function actualConsent(
  rows: LedgerRow[],
  context: OwnerListingContext,
): LedgerRow | undefined {
  return [...rows]
    .filter((row) => {
      if (
        row.subject_matches_current_owner !== true ||
        !listingActions.has(row.action) ||
        !row.version.trim() ||
        !Number.isFinite(Date.parse(row.accepted_at))
      )
        return false;
      const direct = row.record_kind === context.recordKind && row.record_id === context.recordId;
      const related =
        row.record_kind === "property_application" &&
        row.record_id === context.relatedApplicationId;
      if (row.assisted) return row.actor_role === "admin_attestation" && (direct || related);
      if (row.action === "owner_listing_terms_attested") return false;
      if (row.actor_role === "guest")
        return (
          row.source === "private_link" &&
          row.action === "owner_review_submit" &&
          row.record_kind === "owner_review" &&
          row.record_id === context.verifiedOwnerReviewId
        );
      return (
        row.actor_role === "owner" && !!context.ownerUserId && row.actor_id === context.ownerUserId
      );
    })
    .sort((a, b) => Date.parse(b.accepted_at) - Date.parse(a.accepted_at))[0];
}
function clean(value: string) {
  return value.replace(/[\r\n\t]+/g, " ").trim();
}
function statusSentence(context: OwnerListingContext) {
  if (context.deleted)
    return "Your listing is currently inactive and is not visible to property seekers.";
  if (context.isProperty && context.status === "published")
    return "Your listing is published on Nimra Properties.";
  if (context.status === "rejected")
    return "Your listing submission has not been approved. Please contact us if you have questions.";
  if (context.status === "changes_requested")
    return "We need a few changes or clarifications before the listing can be approved.";
  if (context.status === "ready_to_publish")
    return "Your application is approved for the next publishing step. The listing is not yet live.";
  if (context.isProperty && context.status === "draft")
    return "Your listing is currently saved as a draft and is not yet live.";
  if (context.status === "converted")
    return "Your application has been converted to a listing record. Please confirm its current publication status with us.";
  if (["pending_review", "under_verification", "new", "submitted"].includes(context.status))
    return "We have received your submission and will review it before publication.";
  return "Your listing request has been recorded. Please contact us for the latest status.";
}
export function ownerAcknowledgementDraft(
  context: OwnerListingContext,
  rows: LedgerRow[],
  compact = false,
) {
  const ref = context.reference ? clean(context.reference) : "";
  const name = clean(context.name) || "Property Owner";
  const title = clean(context.title) || "your property";
  const consent = actualConsent(rows, context);
  const acceptedDate = consent
    ? new Date(consent.accepted_at).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
      })
    : "";
  const acknowledgement = consent
    ? consent.assisted
      ? `Nimra recorded your stated agreement to Terms & Conditions (version ${clean(consent.version)}) on ${acceptedDate}.`
      : `You acknowledged Nimra Terms & Conditions (version ${clean(consent.version)}) on ${acceptedDate}.`
    : "";
  const body = [
    `Hello ${name},`,
    `Thank you for choosing Nimra Properties for ${title}${ref ? " (reference " + ref + ")" : ""}. ${statusSentence(context)}`,
    acknowledgement,
    consent && consent.version !== NIMRA_TERMS_VERSION
      ? "The recorded acceptance applies to that earlier version only. The current policy below is provided for review, not a new acceptance."
      : "",
    compact
      ? `Listing and guided visits are free. Current brokerage: sale ${NIMRA_BROKERAGE.salePercentEach}% each below ₹1 crore, or ${NIMRA_BROKERAGE.salePercentEachAtOrAboveThreshold}% each at ₹1 crore or above; rental Owner ₹0, Seeker one month’s base rent. Payable at the token stage after written agreement and approval of the deal summary. Review separate token and refund terms before paying.`
      : `Basic listing, guided site visits and the platform are free. Under the current policy, once both parties agree the transaction in writing and approve the deal summary and brokerage terms, brokerage is payable at the token-payment stage, before the transaction proceeds. It is separate from the property token, deposit, rent or purchase consideration payable directly between the parties. Sale — ${NIMRA_BROKERAGE.salePercentEach}% from each party below ₹1 crore, or ${NIMRA_BROKERAGE.salePercentEachAtOrAboveThreshold}% from each party at ₹1 crore or above; rental — Owner ₹0 and Seeker one month's agreed base rent. For unjustified sale or rental cancellation by a paying party, up to 15% of their actual brokerage paid may be retained and at least 85% refunded; innocent paying parties receive a full refund. This is subject to review and applicable law, not automatic forfeiture. Review the deal summary and terms before paying. Optional services are quoted separately.`,
    `Current Terms & Conditions (version ${NIMRA_TERMS_VERSION}): ${productionOrigin}${NIMRA_TERMS_PATH}`,
    "Please contact us if any listing details need correction or you have questions.",
    compact
      ? !consent || consent.version !== NIMRA_TERMS_VERSION
        ? "We can share a secure prefilled listing review link to confirm the listing details and current terms."
        : ""
      : "Please reply to acknowledge this confirmation or tell us if anything is incorrect.",
    "Thank you,\nNimra Properties",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: `Nimra Properties | Listing acknowledgement${ref ? " — " + ref : ""}`, body };
}
export function ownerAcknowledgementLinks(
  email: string | null,
  phone: string | null,
  draft: { subject: string; body: string },
) {
  const checkedEmail = z.string().email().safeParse(email?.trim());
  const validEmail = checkedEmail.success ? checkedEmail.data : null;
  const validPhone = normalizeWhatsAppRecipient(phone ?? "");
  const gmail = validEmail ? new URL("https://mail.google.com/mail/") : null;
  if (gmail)
    gmail.search = new URLSearchParams({
      view: "cm",
      fs: "1",
      authuser: CONTACT.email,
      to: validEmail!,
      su: draft.subject,
      body: draft.body,
    }).toString();
  return {
    gmail: gmail?.href ?? null,
    mailto: validEmail
      ? `mailto:${encodeURIComponent(validEmail)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`
      : null,
    whatsapp: validPhone ? whatsappDraft(validPhone, draft.body) : null,
  };
}
