import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { CONTACT } from "@/lib/constants";
import { tokenPartyFinanceSchema } from "@/lib/deal-brokerage";
export const dealMessageContactSchema = z.object({
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export function DealAcknowledgementDraft({
  contact,
  finance,
  reference,
  propertyReference,
  tokenConfirmed,
  status,
}: {
  contact: z.infer<typeof dealMessageContactSchema>;
  finance: z.infer<typeof tokenPartyFinanceSchema>;
  reference: string;
  propertyReference: string;
  tokenConfirmed: string | null;
  status: string;
}) {
  const [verified, setVerified] = useState(false);
  const [copied, setCopied] = useState(false);
  const safe = (v: string) => v.replace(/[\r\n\t]/g, " ").trim();
  const format = (v: number) => money.format(v / 100);
  const cancelled = status === "lost" || status === "cancelled_after_closure";
  const currentState = cancelled
    ? status === "cancelled_after_closure"
      ? "The transaction was successfully closed and later cancelled."
      : "The deal did not proceed."
    : status === "closed"
      ? "The transaction has been recorded as closed."
      : tokenConfirmed
        ? "The direct-party token arrangement has been documented."
        : "The token stage is not yet documented. Brokerage is not yet due.";
  const amount =
    tokenConfirmed || status === "closed"
      ? `Brokerage recorded as received: ${format(finance.paid)}. ${!cancelled ? `Outstanding based on verified receipts: ${format(Math.max(0, finance.fee - finance.paid))}.` : ""}`
      : "No token-stage amount is requested at this time.";
  const refund = finance.review
    ? `Reviewed retention: ${format(finance.review.retain)}. Approved refund: ${format(finance.review.refund)}. ${finance.review.refunded_at ? "Refund recorded as paid." : finance.review.refund ? "Refund payment is pending; this is not a payment receipt." : "No approved refund is due."}`
    : cancelled && finance.paid > 0
      ? "Cancellation refund review is pending; no automatic deduction has been made."
      : "";
  const subject = `Nimra deal ${safe(reference)} – agreement confirmation`;
  const body = [
    `Hello ${safe(contact.name)},`,
    `Both parties' written deal agreements are recorded for ${safe(reference)} (${safe(propertyReference)}).`,
    `Your agreed brokerage: ${format(finance.fee)}. ${currentState}`,
    amount,
    refund,
    "Any separate property token is between the parties; Nimra does not hold it. Please reply to acknowledge this update and tell us if anything is incorrect or if you need assistance.",
    "Nimra Properties",
  ]
    .filter(Boolean)
    .join("\n\n");
  useEffect(() => {
    setVerified(false);
    setCopied(false);
  }, [body, contact.phone, contact.email]);
  const phone = contact.phone?.replace(/\D/g, "") ?? "";
  const wa =
    phone.length === 10 ? "91" + phone : phone.length >= 11 && phone.length <= 15 ? phone : "";
  const email = contact.email?.trim() ?? "";
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer font-medium text-primary">
        Prepare {finance.party === "owner" ? "Owner" : "Seeker"} deal update
      </summary>
      <div className="mt-2 space-y-2 text-sm">
        <p>
          Review the draft and verify this is the correct recipient. Opening Gmail or WhatsApp does
          not send anything.
        </p>
        <div className="whitespace-pre-wrap rounded border bg-background p-3 text-xs">{body}</div>
        <label className="flex gap-2">
          <input
            type="checkbox"
            checked={verified}
            onChange={(e) => setVerified(e.target.checked)}
          />
          I verified this recipient and reviewed the exact message.
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!verified}
            onClick={() => {
              void navigator.clipboard.writeText(body).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy message"}
          </Button>
          {verified && wa && (
            <Button asChild variant="outline">
              <a
                target="_blank"
                rel="noopener noreferrer"
                href={`https://wa.me/${wa}?text=${encodeURIComponent(body)}`}
              >
                Open WhatsApp draft
              </a>
            </Button>
          )}
          {verified && validEmail && (
            <Button asChild variant="outline">
              <a
                target="_blank"
                rel="noopener noreferrer"
                href={`https://mail.google.com/mail/?authuser=${encodeURIComponent(CONTACT.email)}&view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}
              >
                Open Gmail draft
              </a>
            </Button>
          )}
        </div>
      </div>
    </details>
  );
}
