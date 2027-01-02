import { useCallback, useEffect, useState } from "react";
import { useAdminRefreshTick } from "@/lib/use-admin-refresh";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";
import { productionOrigin } from "@/lib/production-url";
import { z } from "zod";
import { toast } from "sonner";
const kinds = z.enum([
  "seeker_intake",
  "collection",
  "owner_review",
  "service_tracking",
  "visit_feedback",
  "blank_seeker",
  "blank_owner",
  "blank_service",
]);
const schema = z.object({
  id: z.string().uuid(),
  kind: kinds,
  reference: z.string().nullable(),
  recipient_name: z.string().nullable(),
  recipient_phone: z.string().nullable(),
  source: z.string().nullable().optional(),
  status: z.string(),
  created_at: z.string(),
  expires_at: z.string().nullable(),
  shared_at: z.string().nullable(),
  opened_at: z.string().nullable(),
  submitted_at: z.string().nullable(),
  followed_up_at: z.string().nullable(),
  record_id: z.string().uuid().nullable(),
  contact_id: z.string().uuid().nullable(),
  contact_verified: z.boolean().nullable(),
  contact_via: z.string().nullable(),
});
type Entry = z.infer<typeof schema>;
// Migration 0097 adds these two admin-only RPCs. Keep this narrow contract until generated types are refreshed.
const trackingRpc = supabase.rpc.bind(supabase) as unknown as {
  (
    name: "admin_bind_blank_form_response",
    args: { form_id: string; reference: string },
  ): PromiseLike<{ data: unknown; error: unknown }>;
  (name: "admin_shared_forms"): PromiseLike<{ data: unknown; error: unknown }>;
  (
    name: "admin_mark_shared_form",
    args: { kind: Entry["kind"]; form_id: string; action: "sent" | "follow_up" },
  ): PromiseLike<{ data: unknown; error: unknown }>;
};
const labels: Record<Entry["kind"], string> = {
  seeker_intake: "Seeker requirement form",
  collection: "Curated property collection",
  owner_review: "Owner listing review",
  service_tracking: "Service quotation / tracking",
  visit_feedback: "Visit feedback",
  blank_seeker: "Blank Seeker requirement",
  blank_owner: "Blank Owner listing",
  blank_service: "Blank service request",
};
const time = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Not recorded";
function RecordLink({ row }: { row: Entry }) {
  if (!row.record_id) return null;
  if (row.kind === "owner_review")
    return (
      <Button size="sm" variant="outline" asChild>
        <Link to="/admin/properties/$propertyId" params={{ propertyId: row.record_id }}>
          Open listing
        </Link>
      </Button>
    );
  if (row.kind === "blank_owner")
    return (
      <Button size="sm" variant="outline" asChild>
        <Link to="/admin/applications/$applicationId" params={{ applicationId: row.record_id }}>
          Open application
        </Link>
      </Button>
    );
  if (row.kind === "service_tracking" || row.kind === "blank_service")
    return (
      <Button size="sm" variant="outline" asChild>
        <Link to="/admin/service-requests/$requestId" params={{ requestId: row.record_id }}>
          Open request
        </Link>
      </Button>
    );
  if (row.kind === "visit_feedback")
    return (
      <Button size="sm" variant="outline" asChild>
        <Link to="/admin/visits/$visitId" params={{ visitId: row.record_id }}>
          Open visit
        </Link>
      </Button>
    );
  if (row.kind === "collection" || row.submitted_at)
    return (
      <Button size="sm" variant="outline" asChild>
        <Link to="/admin/requirements/$requirementId" params={{ requirementId: row.record_id }}>
          Open requirement
        </Link>
      </Button>
    );
  return null;
}
export function AdminSharedForms() {
  const [rows, setRows] = useState<Entry[]>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [prepared, setPrepared] = useState<{ id: string; url: string; phone: string | null }>();
  const [bind, setBind] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [replace, setReplace] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const { data, error } = await trackingRpc("admin_shared_forms");
      const parsed = schema.array().safeParse(data);
      if (error || !parsed.success) throw Error();
      setRows(parsed.data);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);
  const refreshTick = useAdminRefreshTick();
  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("nimra-shared-forms-refresh", refresh);
    return () => window.removeEventListener("nimra-shared-forms-refresh", refresh);
  }, [load, refreshTick]);
  async function bindResponse(row: Entry) {
    if (!reference.trim() || busy) return;
    setBusy(row.id);
    try {
      const { error } = await trackingRpc("admin_bind_blank_form_response", {
        form_id: row.id,
        reference: reference.trim(),
      });
      if (error) throw Error();
      toast.success("Existing submission linked.");
      setBind(null);
      setReference("");
      await load();
    } catch {
      toast.error(
        "No matching submission was found for this recipient and reference. Check the record.",
      );
    } finally {
      setBusy("");
    }
  }
  async function mark(row: Entry, action: "sent" | "follow_up") {
    if (busy) return;
    setBusy(row.id);
    try {
      const { error } = await trackingRpc("admin_mark_shared_form", {
        kind: row.kind,
        form_id: row.id,
        action,
      });
      if (error) throw Error();
      toast.success(action === "sent" ? "Marked as sent" : "Follow-up recorded");
      await load();
    } catch {
      toast.error("Could not record the action. Try again.");
    } finally {
      setBusy("");
    }
  }
  async function reissue(row: Entry) {
    if (busy || !row.contact_id || !row.contact_verified || !row.contact_via) return;
    setBusy(row.id);
    try {
      const { data, error } = await supabase.rpc("prepare_concierge_intake", {
        contact: row.contact_id,
        channel: row.contact_via,
      });
      const result = z
        .object({ id: z.string().uuid(), token: z.string().regex(/^[a-f0-9]{64}$/) })
        .safeParse(data);
      if (error || !result.success) throw Error();
      setPrepared({
        id: result.data.id,
        url: new URL(
          "/property-intake/" + result.data.id + "#" + result.data.token,
          productionOrigin,
        ).href,
        phone: row.recipient_phone,
      });
      setReplace(null);
      await load();
    } catch {
      toast.error("Could not prepare a new invitation. Check contact verification.");
    } finally {
      setBusy("");
    }
  }
  const active = rows?.filter(
    (row) => !row.submitted_at && !["revoked", "expired", "stale"].includes(row.status),
  );
  const visible = showHistory ? rows : active;
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-primary">Shared forms & follow-ups</h2>
        <Button size="sm" variant="outline" onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? "Show open forms" : "View history"}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Track private forms and collections. Mark sent only after sending the message; opening
        WhatsApp is not a delivery confirmation. Recipient-specific blank forms track the link;
        generic copies are untracked. A response is linked only to an existing matching submission.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load shared forms.{" "}
          <Button variant="outline" size="sm" onClick={() => void load()}>
            Retry
          </Button>
        </p>
      ) : !rows ? (
        <p role="status" className="text-sm">
          Loading shared forms.
        </p>
      ) : !visible?.length ? (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
          No {showHistory ? "tracked forms" : "open forms to follow up"}.
        </p>
      ) : null}
      {prepared && (
        <div className="rounded-lg border p-3 space-y-2">
          <p className="font-medium">New private invitation ready</p>
          <input
            aria-label="New private invitation"
            className="w-full rounded border p-2 text-xs"
            readOnly
            value={prepared.url}
            onFocus={(e) => e.currentTarget.select()}
          />
          <p className="text-xs text-muted-foreground">
            Copy this link or open a WhatsApp draft below. Mark the new invitation sent manually
            once it has been sent.
          </p>
          {prepared.phone && normalizeWhatsAppRecipient(prepared.phone) && (
            <Button asChild size="sm">
              <a
                href={
                  whatsappDraft(
                    normalizeWhatsAppRecipient(prepared.phone)!,
                    `Hello! Nimra Properties invites you to share your property requirements: ${prepared.url}`,
                  ) ?? "#"
                }
                target="_blank"
                rel="noreferrer"
              >
                Open WhatsApp draft
              </a>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setPrepared(undefined)}>
            Close
          </Button>
        </div>
      )}
      <div className="space-y-3">
        {visible?.map((row) => {
          const phone = normalizeWhatsAppRecipient(row.recipient_phone ?? "");
          const chat = phone
            ? whatsappDraft(
                phone,
                `Hello${row.recipient_name ? " " + row.recipient_name : ""}, following up from Nimra Properties on your ${labels[row.kind].toLowerCase()}${row.reference ? " (" + row.reference + ")" : ""}. Please let us know if you need any assistance.`,
              )
            : null;
          const closed = !!row.submitted_at || ["revoked", "expired", "stale"].includes(row.status);
          return (
            <article key={row.kind + row.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-primary">
                    {row.recipient_name || "Recipient not recorded"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {labels[row.kind]}
                    {row.reference ? " · " + row.reference : ""}
                  </p>
                </div>
                <StatusBadge status={row.status} />
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Prepared</dt>
                <dd>{time(row.created_at)}</dd>
                <dt className="text-muted-foreground">Marked sent</dt>
                <dd>{time(row.shared_at)}</dd>
                <dt className="text-muted-foreground">Opened</dt>
                <dd>{time(row.opened_at)}</dd>
                <dt className="text-muted-foreground">Responded</dt>
                <dd>{time(row.submitted_at)}</dd>
                {row.followed_up_at && (
                  <>
                    <dt className="text-muted-foreground">Last follow-up</dt>
                    <dd>{time(row.followed_up_at)}</dd>
                  </>
                )}
              </dl>
              <p className="text-xs text-muted-foreground">
                {closed
                  ? row.submitted_at
                    ? "Response received. Review the linked record."
                    : "Link no longer available. Open the record to prepare a new link."
                  : !row.shared_at
                    ? "Next: send the private link and mark sent."
                    : row.opened_at
                      ? "Next: check whether the recipient needs help."
                      : "Next: follow up if the recipient has not responded."}
              </p>
              <div className="flex flex-wrap gap-2">
                <RecordLink row={row} />
                {!closed && !row.shared_at && (
                  <Button size="sm" disabled={!!busy} onClick={() => void mark(row, "sent")}>
                    Mark sent
                  </Button>
                )}
                {!closed && chat && (
                  <Button asChild size="sm" variant="outline">
                    <a href={chat} target="_blank" rel="noreferrer">
                      Follow up on WhatsApp
                    </a>
                  </Button>
                )}
                {!closed && row.shared_at && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => void mark(row, "follow_up")}
                  >
                    Mark followed up
                  </Button>
                )}
                {row.kind === "seeker_intake" && !row.submitted_at && row.contact_verified && (
                  <Button size="sm" variant="outline" onClick={() => setReplace(row.id)}>
                    Prepare replacement link
                  </Button>
                )}
              </div>
              {row.kind.startsWith("blank_") && !row.submitted_at && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setBind(row.id);
                      setReference("");
                    }}
                  >
                    Link existing submission
                  </Button>
                  {bind === row.id && (
                    <form
                      className="space-y-2 rounded border p-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void bindResponse(row);
                      }}
                    >
                      <label className="block text-sm">
                        Actual submission reference
                        <input
                          value={reference}
                          onChange={(event) => setReference(event.target.value)}
                          className="w-full min-h-10 rounded border px-2"
                          required
                        />
                      </label>
                      <p className="text-xs text-muted-foreground">
                        Enter the reference of the real form submission for this recipient. This
                        does not create another record.
                      </p>
                      <Button size="sm" disabled={!!busy}>
                        Verify and link
                      </Button>{" "}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setBind(null)}
                      >
                        Cancel
                      </Button>
                    </form>
                  )}
                </>
              )}
              {replace === row.id && (
                <div className="rounded border border-amber-300 p-2 space-y-2 text-sm">
                  <p>
                    Preparing a replacement will invalidate the previous unsubmitted invitation.
                    Continue only if you need to send a new link.
                  </p>
                  <Button size="sm" disabled={!!busy} onClick={() => void reissue(row)}>
                    Replace invitation
                  </Button>{" "}
                  <Button size="sm" variant="outline" onClick={() => setReplace(null)}>
                    Cancel
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
