import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Appointments } from "@/components/Appointments";
import { ConciergeServicePayment } from "@/components/concierge/ConciergeServicePayment";
import { AdminShell } from "@/components/admin/AdminShell";

import { serviceQueueEntry, serviceRecord, whatsappDraft } from "@/lib/concierge";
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
      <RequestWorkspace request={requestId} />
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
  const draft =
    link && customer?.verified_at && customer.contact_via === "whatsapp"
      ? whatsappDraft(
          customer.phone,
          `Nimra has an update for service request ${customer.reference}. Review the details here: ${link}`,
        )
      : null;
  return (
    <div className="space-y-4">
      <Link to="/admin/photoshoots" className="text-primary underline">
        Service and photoshoot requests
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
          {customer && (
            <section className="space-y-2 rounded-lg border p-4">
              <h2 className="font-semibold text-primary">{customer.full_name}</h2>
              <AdminContactActions
                phone={customer.phone}
                path="/request-service"
                message={
                  draft ? `Nimra has an update for your service request: ${link}` : undefined
                }
              />
              {!customer.verified_at ? (
                <details>
                  <summary className="cursor-pointer text-primary">
                    Record contact verification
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
              {draft && (
                <Button asChild>
                  <a href={draft} target="_blank" rel="noreferrer">
                    Open WhatsApp draft
                  </a>
                </Button>
              )}
            </section>
          )}
          {record.lines.map((line) => (
            <article key={line.id} className="space-y-3 rounded-xl border bg-card p-4">
              <h2 className="font-semibold text-primary">{line.title}</h2>
              <p className="text-sm">{line.request_notes}</p>
              {line.quote && (
                <div className="space-y-1 text-sm">
                  <p>
                    Quote {line.quote.version} · ₹
                    {(line.quote.amount / 100).toLocaleString("en-IN")}
                  </p>
                  <p>{line.quote.scope}</p>
                  {line.quote.response && <p>Response: {line.quote.response}</p>}
                </div>
              )}
              {line.quote?.status === "accepted" ? (
                <>
                  <p className="text-sm font-medium">Accepted scope and price</p>
                  {line.quote.amount > 0 && <ConciergeServicePayment quote={line.quote.id} admin />}
                  <details>
                    <summary className="cursor-pointer font-medium text-primary">
                      Service appointment and closeout
                    </summary>
                    <Appointments role="admin" kind="assistance" focusId={line.id} />
                  </details>
                </>
              ) : (
                <details>
                  <summary className="cursor-pointer text-primary underline">
                    Prepare itemized quote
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
                        "Quote prepared.",
                      );
                    }}
                  >
                    <label className="block space-y-1 text-sm">
                      <span>Agreed scope to offer</span>
                      <Textarea name="scope" minLength={10} maxLength={2000} required />
                    </label>
                    <label className="block space-y-1 text-sm">
                      <span>Exact quote (₹)</span>
                      <Input type="number" name="fee" min={0} max={1000000} step="0.01" required />
                    </label>
                    <Button disabled={busy}>Save quote</Button>
                  </form>
                </details>
              )}
            </article>
          ))}
        </>
      )}
    </div>
  );
}
