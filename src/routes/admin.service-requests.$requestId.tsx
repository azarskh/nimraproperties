import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { ServiceQuoteShare } from "@/components/admin/ServiceQuoteShare";
import {
  offeredServiceQuotes,
  serviceQuoteCurrency,
  serviceQuoteMessage,
  serviceQuoteReference,
} from "@/lib/service-quotes";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Appointments } from "@/components/Appointments";
import { ConciergeServicePayment } from "@/components/concierge/ConciergeServicePayment";
import { AdminShell } from "@/components/admin/AdminShell";

import {
  normalizeWhatsAppRecipient,
  serviceQueueEntry,
  serviceRecord,
  whatsappDraft,
} from "@/lib/concierge";
import { productionOrigin } from "@/lib/production-url";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/admin/service-requests/$requestId")({
  component: AdminService,
});

function AdminService() {
  const { requestId } = Route.useParams();
  return (
    <AdminShell>
      <RequestWorkspace key={requestId} request={requestId} />
    </AdminShell>
  );
}

function RequestWorkspace({ request }: { request: string }) {
  const [record, setRecord] = useState<z.infer<typeof serviceRecord> | null>();
  const [customer, setCustomer] = useState<z.infer<typeof serviceQueueEntry>>();
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("open_concierge_service", { request }),
      supabase.rpc("admin_concierge_service_queue"),
    ]).then(
      ([detail, queue]) => {
        if (!active) return;
        const parsed = serviceRecord.safeParse(detail.data);
        setRecord(parsed.success ? parsed.data : null);
        const contacts = serviceQueueEntry.array().safeParse(queue.data);
        setCustomer(
          contacts.success ? contacts.data.find((item) => item.id === request) : undefined,
        );
      },
      () => {
        if (active) setRecord(null);
      },
    );
    return () => {
      active = false;
    };
  }, [request, revision]);
  async function mutation(action: () => PromiseLike<{ error: unknown }>, message: string) {
    if (busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const { error } = await action();
      if (error)
        setNotice({
          error: true,
          text: "Could not save. Check the current request and verification status.",
        });
      else {
        setNotice({ error: false, text: message });
        refresh((value) => value + 1);
      }
    } catch {
      setNotice({ error: true, text: "The connection was interrupted. Refresh before retrying." });
    } finally {
      setBusy(false);
    }
  }
  const recipient = normalizeWhatsAppRecipient(customer?.phone ?? "");
  const acknowledgement = customer
    ? `Hello ${customer.full_name}, Nimra Properties has received your service request (${customer.reference}). We are reviewing your requirements and will share your quotation shortly. Thank you!`
    : "";
  const draft =
    link && customer?.verified_at && recipient
      ? whatsappDraft(recipient, `${acknowledgement} You can track your request here: ${link}`)
      : null;
  return (
    <div className="space-y-4">
      <Link to="/admin/service-requests" className="text-primary underline">
        All service requests
      </Link>
      <h1 className="text-3xl font-semibold text-primary">
        {record?.reference ?? "Service request"}
      </h1>
      {notice && <p role={notice.error ? "alert" : "status"}>{notice.text}</p>}
      {record === null ? (
        <p role="alert">This request could not be opened.</p>
      ) : !record ? (
        <p role="status">Loading…</p>
      ) : (
        <>
          <p>
            {record.location}
            {record.preferred_date ? " · Preferred date " + record.preferred_date : ""}
          </p>
          <section
            aria-labelledby="service-next-steps"
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            <h2 id="service-next-steps" className="font-semibold text-primary">
              What to do next
            </h2>
            <ol className="grid gap-3 sm:grid-cols-3">
              <li className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Step 1</p>
                <h3 className="font-medium">Acknowledge and verify contact</h3>
                <p className="text-sm">
                  {customer?.verified_at
                    ? "Contact verified. Private tracking and quote acceptance are available."
                    : "Acknowledge the request on WhatsApp. Verify the contact after confirming the person and number."}
                </p>
                <p className="text-xs font-semibold text-primary">
                  {customer?.verified_at ? "Verified" : "Verification pending"}
                </p>
                {customer && (
                  <a href="#service-contact" className="text-sm text-primary underline">
                    Open contact actions
                  </a>
                )}
              </li>
              <li className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Step 2</p>
                <h3 className="font-medium">Prepare and save quotations</h3>
                <p className="text-sm">
                  For each requested service, enter the agreed scope and exact amount. Save the
                  quote to create its reference.
                </p>
                <p className="text-xs font-semibold text-primary">
                  {record.lines.filter((item) => item.quote).length} of {record.lines.length}{" "}
                  service quotes saved
                </p>
                <a href="#service-quotes" className="text-sm text-primary underline">
                  Open requested services
                </a>
              </li>
              <li className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Step 3</p>
                <h3 className="font-medium">Select and share the quotation</h3>
                <p className="text-sm">
                  Choose saved items, review the scope and total, then open the WhatsApp draft and
                  send it.
                </p>
                <p className="text-xs font-semibold text-primary">
                  {offeredServiceQuotes(record).length} current quotes ready to share
                </p>
                <a href="#quote-sharing" className="text-sm text-primary underline">
                  Open quote sharing
                </a>
              </li>
            </ol>
            <p className="rounded-md bg-secondary p-3 text-sm">
              <strong>Contact verification:</strong> Verify the contact to share the private
              tracking link and allow quote acceptance through the website. You can share a plain
              quotation on WhatsApp now without verification. No message is sent automatically.
            </p>
          </section>
          {customer && (
            <section id="service-contact" className="scroll-mt-24 space-y-2 rounded-lg border p-4">
              <h2 className="font-semibold text-primary">{customer.full_name}</h2>
              <p className="text-sm text-muted-foreground">
                {customer.phone} / {customer.source} / Preferred contact: {customer.contact_via}
              </p>
              <AdminContactActions
                phone={customer.phone}
                path="/request-service"
                message={acknowledgement}
              />
              {!customer.verified_at ? (
                <details>
                  <summary className="cursor-pointer text-primary">
                    Verify contact for private tracking and acceptance
                  </summary>
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const checks = String(new FormData(event.currentTarget).get("checks"));
                      void mutation(
                        () =>
                          supabase.rpc("admin_verify_concierge_contact", {
                            contact: customer.contact_id,
                            checks,
                          }),
                        "Contact verified.",
                      );
                    }}
                  >
                    <label className="block space-y-1 text-sm">
                      <span>How did you verify the contact?</span>
                      <Textarea name="checks" minLength={10} maxLength={500} required />
                    </label>
                    <Button disabled={busy}>Record verification</Button>
                  </form>
                </details>
              ) : (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void mutation(async () => {
                      const result = await supabase.rpc("admin_service_share_link", { request });
                      if (result.data)
                        setLink(`${productionOrigin}/service-status/${request}#${result.data}`);
                      return { error: result.error };
                    }, "Private link prepared. The previous guest link is revoked.")
                  }
                >
                  Prepare or replace private link
                </Button>
              )}
              {link && <p className="break-all select-all text-xs">{link}</p>}
              <div className="flex flex-wrap gap-2">
                {recipient && (
                  <Button asChild variant="outline">
                    <a
                      href={whatsappDraft(recipient, acknowledgement) ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Acknowledge on WhatsApp
                    </a>
                  </Button>
                )}
                {draft && (
                  <Button asChild variant="outline">
                    <a href={draft} target="_blank" rel="noreferrer">
                      Share private status link
                    </a>
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                WhatsApp opens a message draft for manual review and sending. Verify the customer
                before generating their private tracking link; save quotations first.
              </p>
            </section>
          )}
          <ServiceQuoteShare
            record={record}
            {...(customer ? { customer } : {})}
            privateLink={link}
          />
          <section
            id="service-quotes"
            className="scroll-mt-24 space-y-3"
            aria-label="Requested services and quotes"
          >
            <h2 className="font-semibold text-primary">Requested services</h2>
            {record.lines.map((line) => (
              <article key={line.id} className="space-y-3 rounded-xl border bg-card p-4">
                <h2 className="font-semibold text-primary">{line.title}</h2>
                <p className="text-sm">{line.request_notes}</p>
                {line.quote && (
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold">
                      {serviceQuoteReference(record, line)} /{" "}
                      {serviceQuoteCurrency.format(line.quote.amount / 100)}
                    </p>
                    <p className="whitespace-pre-wrap break-words">{line.quote.scope}</p>
                    {line.quote.status === "offered" &&
                      recipient &&
                      customer &&
                      (() => {
                        const selected = offeredServiceQuotes(record).filter(
                          (item) => item.id === line.id,
                        );
                        const content = serviceQuoteMessage({
                          record,
                          lines: selected,
                          customerName: customer.full_name,
                          verified: Boolean(customer.verified_at),
                          privateLink: link,
                        });
                        const href = whatsappDraft(recipient, content);
                        return href && href.length <= 7000 ? (
                          <Button asChild variant="outline">
                            <a href={href} target="_blank" rel="noreferrer">
                              Share this quote on WhatsApp
                            </a>
                          </Button>
                        ) : (
                          <a href="#quote-sharing" className="underline text-primary">
                            Copy or share this quotation above
                          </a>
                        );
                      })()}
                    {line.quote.response && <p>Response: {line.quote.response}</p>}
                  </div>
                )}
                {line.quote?.status === "accepted" ? (
                  <>
                    <p className="text-sm font-medium">Accepted scope and price</p>
                    {line.quote.amount > 0 && (
                      <ConciergeServicePayment quote={line.quote.id} admin />
                    )}
                    <details>
                      <summary className="cursor-pointer font-medium text-primary">
                        Service appointment and closeout
                      </summary>
                      <Appointments role="admin" kind="assistance" focusId={line.id} />
                    </details>
                  </>
                ) : (
                  <details open={!line.quote || undefined}>
                    <summary className="cursor-pointer text-primary underline">
                      {line.quote ? "Revise itemized quote" : "Prepare itemized quote"}
                    </summary>
                    <form
                      className="mt-2 space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const values = new FormData(event.currentTarget);
                        void mutation(
                          () =>
                            supabase.rpc("admin_offer_concierge_service", {
                              line: line.id,
                              scope: String(values.get("scope")),
                              fee_paise: Math.round(Number(values.get("fee")) * 100),
                            }),
                          "Quote saved. Share the itemized quotation using the WhatsApp action above or on this service card.",
                        );
                      }}
                    >
                      <label className="block space-y-1 text-sm">
                        <span>Agreed scope to offer</span>
                        <Textarea
                          key={line.quote?.id ?? line.id}
                          name="scope"
                          minLength={10}
                          maxLength={2000}
                          defaultValue={line.quote?.scope ?? ""}
                          required
                        />
                      </label>
                      <label className="block space-y-1 text-sm">
                        <span>Exact quote (₹)</span>
                        <Input
                          key={line.quote?.id ?? line.id}
                          type="number"
                          name="fee"
                          min={0}
                          max={1000000}
                          step="0.01"
                          defaultValue={line.quote ? line.quote.amount / 100 : ""}
                          required
                        />
                      </label>
                      <Button disabled={busy}>Save quote</Button>
                    </form>
                  </details>
                )}
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
