import { useState } from "react";
import { normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";
import {
  offeredServiceQuotes,
  serviceQuoteCurrency,
  serviceQuoteMessage,
  serviceQuoteReference,
  type ServiceQuoteRecord,
} from "@/lib/service-quotes";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { QuoteWhatsAppAction } from "@/components/admin/QuoteWhatsAppAction";

export function ServiceQuoteShare({
  record,
  customer,
  privateLink,
  ensurePrivateLink,
  disabled = false,
}: {
  record: ServiceQuoteRecord;
  customer?: { full_name: string; phone: string; contact_via: string; verified_at: string | null };
  privateLink?: string;
  ensurePrivateLink?: (() => Promise<string>) | undefined;
  disabled?: boolean;
}) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [copying, setCopying] = useState(false);
  const offers = offeredServiceQuotes(record);
  const chosen = offers.filter((line) => !excluded.includes(line.quote.id));
  const recipient = normalizeWhatsAppRecipient(customer?.phone ?? "");
  const contentForLink = (link?: string) =>
    chosen.length
      ? serviceQuoteMessage({
          record,
          lines: chosen,
          customerName: customer?.full_name ?? "there",
          privateLink: link ?? "",
          verified: Boolean(customer?.verified_at),
          message,
        })
      : "";
  const content = contentForLink(customer?.verified_at ? privateLink : undefined);
  const draft = recipient && content ? whatsappDraft(recipient, content) : null;
  const longDraft = Boolean(draft && draft.length > 7000);
  const amount = serviceQuoteCurrency.format(
    chosen.reduce((sum, line) => sum + line.quote.amount, 0) / 100,
  );
  return (
    <section id="quote-sharing" className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <h2 className="font-semibold text-primary">Share quotation</h2>
        <p className="text-sm text-muted-foreground">
          Request {record.reference}. Select the saved quote items to send to this customer.
        </p>
      </div>
      {offers.length ? (
        <>
          <fieldset className="space-y-2">
            <legend className="sr-only">Saved quote items</legend>
            {offers.map((line) => (
              <label key={line.quote.id} className="flex items-start gap-3 rounded-lg border p-3">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={!excluded.includes(line.quote.id)}
                  onChange={(event) => {
                    setCopyStatus("");
                    setExcluded((current) =>
                      event.target.checked
                        ? current.filter((id) => id !== line.quote.id)
                        : [...current, line.quote.id],
                    );
                  }}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="block font-medium">
                    {line.title} - {serviceQuoteCurrency.format(line.quote.amount / 100)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {serviceQuoteReference(record, line)}
                  </span>
                  <span className="block whitespace-pre-wrap break-words text-sm">
                    {line.quote.scope}
                  </span>
                </div>
              </label>
            ))}
          </fieldset>
          <p className="font-semibold">Selected total: {amount}</p>
          <label className="block space-y-1 text-sm">
            <span>Additional WhatsApp message (optional)</span>
            <Textarea
              rows={2}
              maxLength={500}
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                setCopyStatus("");
              }}
              placeholder="For example, available dates or a note for the customer."
            />
          </label>
          {!customer ? (
            <p role="status" className="text-sm">
              Customer contact details could not load. Open the current request or copy the
              quotation below.
            </p>
          ) : !recipient ? (
            <p role="status" className="text-sm">
              A valid customer phone is needed to open WhatsApp. You can still copy the quotation.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Recipient: {customer.phone}.{" "}
              {customer.contact_via === "whatsapp"
                ? "WhatsApp is their preferred contact."
                : "Their preferred contact is " +
                  customer.contact_via +
                  ". Confirm that WhatsApp is appropriate before sending."}
            </p>
          )}
          {!customer?.verified_at && (
            <p className="text-sm rounded-md border p-2">
              You can share this quotation text with the contact. To include their private tracking
              link or enable private quote acceptance, first record contact verification above.
            </p>
          )}
          {customer?.verified_at && !privateLink && (
            <p className="text-sm text-muted-foreground">
              Sharing or copying the quotation automatically attaches a private tracking link.
              Previously shared links remain valid.
            </p>
          )}
          {!chosen.length && (
            <p role="status" className="text-sm">
              Select at least one saved quote.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <QuoteWhatsAppAction
              recipient={recipient}
              verified={Boolean(customer?.verified_at)}
              {...(privateLink ? { privateLink } : {})}
              ensurePrivateLink={ensurePrivateLink}
              contentForLink={contentForLink}
              label="Share selected quotes on WhatsApp"
              disabled={disabled || copying || !chosen.length}
            />
            <Button
              type="button"
              variant="outline"
              disabled={!content || copying || disabled}
              onClick={async () => {
                setCopying(true);
                let text = content;
                try {
                  if (customer?.verified_at && ensurePrivateLink)
                    text = contentForLink(await ensurePrivateLink());
                } catch (error) {
                  setCopyStatus(
                    error instanceof Error
                      ? error.message
                      : "Could not prepare a private link. Try copying again.",
                  );
                  setCopying(false);
                  return;
                }
                try {
                  await navigator.clipboard.writeText(text);
                  setCopyStatus("Quotation copied.");
                } catch {
                  setCopyStatus("Copy the quotation from the preview below.");
                } finally {
                  setCopying(false);
                }
              }}
            >
              {copying ? "Preparing quotation..." : "Copy quotation text"}
            </Button>
            {longDraft && recipient && (
              <Button asChild variant="outline">
                <a
                  href={whatsappDraft(recipient, "") ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open WhatsApp chat
                </a>
              </Button>
            )}
          </div>
          {longDraft && (
            <p className="text-sm">
              The selected quote is too long for a reliable direct WhatsApp link. Copy the complete
              text then open the chat and paste it.
            </p>
          )}
          {copyStatus && (
            <p role="status" className="text-sm">
              {copyStatus}
            </p>
          )}
          {content && (
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium text-primary">
                Preview the WhatsApp message
              </summary>
              <p className="mt-2 select-all whitespace-pre-wrap break-words text-sm">{content}</p>
            </details>
          )}
          <p className="text-xs text-muted-foreground">
            This only opens a WhatsApp draft. Review the recipient and message, then send it
            manually; no automatic messages are sent.
          </p>
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          No current offered quotes to share. Prepare and save a price and scope for a requested
          service below.
        </p>
      )}
    </section>
  );
}
