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
            <p className="rounded-lg bg-secondary p-3 text-sm">
              Request received. Nimra will review your requirements and share a quotation. Save this
              private link to return in another session, or contact Nimra to request a replacement
              link.
            </p>
            <p>
              {record.reference} · {record.location}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {record.lines.map((item) => (
              <article key={item.id} className="space-y-2 rounded-lg border bg-card p-4">
                <h2 className="font-semibold text-primary">{item.title}</h2>
                <p className="text-sm">{item.request_notes}</p>
                {!item.quote ? (
                  <p className="text-sm text-muted-foreground">Nimra is preparing a quote.</p>
                ) : (
                  <>
                    <p className="text-sm font-semibold">
                      {serviceQuoteReference(record, item)} /{" "}
                      {serviceQuoteCurrency.format(item.quote.amount / 100)}
                    </p>
                    <p className="whitespace-pre-wrap text-sm">{item.quote.scope}</p>
                    {item.quote.status === "accepted" && item.quote.amount > 0 && (
                      <ConciergeServicePayment quote={item.quote.id} />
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
                            const { error: failure } = await supabase.rpc(
                              "respond_concierge_service",
                              {
                                quote: item.quote.id,
                                token,
                                response: String(data.get("response")),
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
                          <select className="rounded-md border bg-background px-3" name="response">
                            <option value="changes_requested">Ask for changes</option>
                            <option value="accepted">Accept scope and price</option>
                            <option value="declined">Decline this item</option>
                          </select>
                        </label>
                        <label className="block space-y-1 text-sm">
                          <span>Changes or notes</span>
                          <Textarea name="notes" maxLength={1000} rows={2} />
                        </label>
                        <Button disabled={busy}>Save decision</Button>
                      </form>
                    ) : (
                      <p className="text-sm font-medium">
                        {item.quote.status === "accepted"
                          ? "Quote accepted. Nimra will confirm the next steps."
                          : item.quote.status === "changes_requested"
                            ? "Changes requested"
                            : "Quote declined"}
                      </p>
                    )}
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
