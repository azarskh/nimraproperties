import { ServiceCancellationReview } from "@/components/concierge/ServiceCancellationReview";
import { TermsConsent } from "@/components/TermsConsent";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import {
  ServiceQuotationDocument,
  ServiceOutcomeDocuments,
  ServiceDocumentActions,
} from "@/components/concierge/ServiceQuotationDocument";
import { serviceDate, serviceProgress } from "@/lib/service-document";
import { recordSharedFormOpen } from "@/lib/shared-form-tracking";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import { ConciergeServicePayment } from "@/components/concierge/ConciergeServicePayment";
import { PublicLayout } from "@/components/public/PublicLayout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { serviceRecord } from "@/lib/concierge";
import { serviceQuoteCurrency, serviceQuoteReference } from "@/lib/service-quotes";

export const Route = createFileRoute("/service-status/$requestId")({
  head: () => ({
    meta: [
      { title: "Your service request | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ServiceStatus,
});
function ServiceStatus() {
  const { requestId } = Route.useParams();
  const [record, setRecord] = useState<z.infer<typeof serviceRecord> | null>();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (visualPreview || !z.string().uuid().safeParse(requestId).success) return;
    let active = true;
    const candidate = window.location.hash.slice(1);
    const secret = /^[0-9a-f]{64}$/.test(candidate) ? candidate : null;
    setToken(secret);
    void supabase.rpc("open_concierge_service", { request: requestId, token: secret }).then(
      ({ data }) => {
        if (!active) return;
        const parsed = serviceRecord.safeParse(data);
        if (parsed.success) recordSharedFormOpen("service_tracking", requestId, secret);
        setRecord(parsed.success ? parsed.data : null);
      },
      () => {
        if (active) setRecord(null);
      },
    );
    return () => {
      active = false;
    };
  }, [requestId, version]);
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Your service request</h1>
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : record === null || !z.string().uuid().safeParse(requestId).success ? (
          <p role="alert">This request is unavailable. Open your latest private link.</p>
        ) : !record ? (
          <p role="status">Loading services…</p>
        ) : (
          <>
            <div className="space-y-1 rounded-lg bg-secondary p-4 text-sm">
              <p className="font-semibold text-primary">{serviceStatusSummary(record)}</p>
              <p>
                Save this private link to return in another session, or contact Nimra to request a
                replacement link.
              </p>
            </div>
            <p>
              {record.reference} · {record.location}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <ServiceQuotationDocument record={record} />
            <h2 className="text-xl font-semibold text-primary">Your service progress</h2>
            {record.lines.map((item) => (
              <article key={item.id} className="space-y-2 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-primary">{item.title}</h2>
                  <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-primary">
                    {serviceProgress(item)}
                  </span>
                </div>
                <p className="text-sm">{item.request_notes}</p>
                {item.inspection_instructions && (
                  <div className="space-y-1 rounded-md bg-secondary/60 p-3 text-sm">
                    <p className="font-medium">Physical inspection</p>
                    <p className="whitespace-pre-wrap">{item.inspection_instructions}</p>
                    {item.inspection_at && (
                      <p>Inspection time: {serviceDate(item.inspection_at)}</p>
                    )}
                  </div>
                )}
                {item.scheduled_at && (
                  <p className="text-sm">Scheduled: {serviceDate(item.scheduled_at)}</p>
                )}
                {item.quote?.status === "accepted" && (
                  <ServiceCancellationReview
                    line={item}
                    token={token}
                    onChanged={() => reload((x) => x + 1)}
                  />
                )}
                {!item.quote ? (
                  <p className="text-sm text-muted-foreground">
                    {["required", "scheduled"].includes(item.inspection_state ?? "")
                      ? "An inspection is needed before Nimra can confirm the quotation. No amount is due now."
                      : "Nimra is preparing a quote."}
                  </p>
                ) : (
                  <>
                    <p className="text-sm font-semibold">
                      {serviceQuoteReference(record, item)} /{" "}
                      {serviceQuoteCurrency.format(item.quote.amount / 100)}
                    </p>
                    <p className="whitespace-pre-wrap text-sm">{item.quote.scope}</p>
                    <p className="text-xs text-muted-foreground">
                      Issued: {serviceDate(item.quote.created_at)}
                    </p>
                    <ServiceDocumentActions record={record} lines={[item]} kind="quotation" />
                    {item.quote.status === "accepted" && item.quote.amount > 0 && (
                      <>
                        <p className="text-sm text-muted-foreground">
                          {
                            (
                              {
                                disabled:
                                  "Online checkout not available. Nimra will coordinate payment after acceptance.",
                                awaiting_payment:
                                  "Awaiting payment. Sign in to your linked Owner account to submit proof.",
                                pending: "Payment evidence received; verification pending.",
                                rejected: "Payment evidence needs correction.",
                                verified:
                                  "Payment verified. Nimra can now confirm the service date and time.",
                              } as Record<string, string>
                            )[item.quote.payment_state ?? ""]
                          }
                        </p>
                        <ConciergeServicePayment
                          quote={item.quote.id}
                          onChanged={() => reload((current) => current + 1)}
                        />
                      </>
                    )}
                    {item.quote.status === "offered" ? (
                      <form
                        className="space-y-2"
                        onSubmit={async (event) => {
                          event.preventDefault();
                          if (busy || !item.quote) return;
                          const data = new FormData(event.currentTarget);
                          setBusy(true);
                          setError("");
                          try {
                            const rpc = supabase.rpc.bind(supabase) as unknown as (
                              name: string,
                              args: Record<string, unknown>,
                            ) => PromiseLike<{ error: { message: string } | null }>;
                            const response = String(data.get("response"));
                            if (response === "accepted" && !consents[item.quote.id]) {
                              setError(
                                "Read and accept the current Terms & Conditions before accepting this quote.",
                              );
                              return;
                            }
                            const { error: failure } = await rpc(
                              "respond_concierge_service_terms",
                              {
                                quote: item.quote.id,
                                token,
                                response,
                                terms_version: NIMRA_TERMS_VERSION,
                                accepted_terms: Boolean(consents[item.quote.id]),
                                notes: String(data.get("notes") ?? ""),
                              },
                            );
                            if (failure)
                              setError(
                                failure.message ===
                                  "Nimra must verify the contact before accepting this quote"
                                  ? failure.message
                                  : "Could not save. Check your latest quote and try again.",
                              );
                            else reload((current) => current + 1);
                          } catch {
                            setError("The connection was interrupted. Try again.");
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <label className="block space-y-1 text-sm">
                          <span>Your decision</span>
                          <select
                            className="w-full min-h-10 rounded-md border bg-background px-3"
                            name="response"
                            value={decisions[item.quote.id] ?? "changes_requested"}
                            onChange={(event) => {
                              setDecisions((current) => ({
                                ...current,
                                [item.quote!.id]: event.target.value,
                              }));
                              setConsents((current) => ({ ...current, [item.quote!.id]: false }));
                            }}
                          >
                            <option value="changes_requested">Ask for changes</option>
                            <option value="accepted">Accept scope and price</option>
                            <option value="declined">Decline this item</option>
                          </select>
                        </label>
                        <label className="block space-y-1 text-sm">
                          <span>Changes or notes</span>
                          <Textarea name="notes" maxLength={1000} rows={2} />
                        </label>
                        {decisions[item.quote.id] === "accepted" && (
                          <TermsConsent
                            checked={Boolean(consents[item.quote.id])}
                            onCheckedChange={(checked) =>
                              setConsents((current) => ({ ...current, [item.quote!.id]: checked }))
                            }
                            action="accept this quotation"
                            disabled={busy}
                          />
                        )}
                        <Button
                          disabled={
                            busy ||
                            (decisions[item.quote.id] === "accepted" && !consents[item.quote.id])
                          }
                        >
                          Save decision
                        </Button>
                      </form>
                    ) : (
                      <p className="text-sm font-medium">
                        {item.quote.status === "accepted"
                          ? "Scope and price accepted."
                          : item.quote.status === "changes_requested"
                            ? "Changes requested"
                            : "Quote declined"}
                      </p>
                    )}
                    <ServiceOutcomeDocuments record={record} line={item} />
                  </>
                )}
              </article>
            ))}
          </>
        )}
      </main>
    </PublicLayout>
  );
}

function serviceStatusSummary(record: z.infer<typeof serviceRecord>) {
  const statuses = record.lines.map(serviceProgress);
  const distinct = [...new Set(statuses)];
  if (distinct.length !== 1)
    return "Your services are at different stages. Review the progress and next action for each item below.";
  const messages: Record<string, string> = {
    Requested: "Request received. Nimra will review the requirements and prepare a quotation.",
    "Inspection required":
      "Physical inspection is required before the price can be confirmed. See the instructions below.",
    "Inspection scheduled":
      "Your physical inspection is scheduled. Check the confirmed inspection time below.",
    "Inspection completed": "Inspection completed. Nimra will prepare the quotation.",
    Quoted: "Your quotation is ready. Review the scope and choose your decision.",
    Accepted:
      "Your quotation is accepted. Advance payment must be verified before Nimra confirms your agreed service date and time (where payment applies).",
    "Scheduling in progress":
      "Nimra is coordinating the service appointment. Review the current status below.",
    Scheduled: "Your service is scheduled. Check the agreed date and time.",
    "In progress": "Work is in progress.",
    Completed:
      "Your service is complete. View the completion record and any verified payment receipt below.",
    "Changes requested": "Your requested changes are with Nimra for review.",
    Declined: "You declined this quotation.",
    Cancelled: "This service was cancelled.",
    "Reschedule requested":
      "The service appointment needs a new time. Nimra will coordinate the updated schedule.",
    "No show":
      "The service appointment was recorded as a no show. Contact Nimra to discuss next steps.",
  };
  return messages[distinct[0] ?? ""] ?? "Review your current service status below.";
}
