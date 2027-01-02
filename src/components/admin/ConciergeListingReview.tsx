import { useEffect, useState } from "react";
import { Eye, RefreshCw } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { collectionReceipt, normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";
import { productionOrigin } from "@/lib/production-url";
import { Button } from "@/components/ui/button";

const status = z.object({
  id: z.string().uuid(),
  status: z.string(),
  version: z.number(),
  revision: z.number(),
  expires_at: z.string(),
  revoked: z.boolean(),
  recipient_changed: z.boolean(),
  corrections: z.string().nullable(),
  responded_at: z.string().nullable(),
  stale: z.boolean(),
  owner_changes: z
    .record(z.string(), z.object({ before: z.unknown(), after: z.unknown() }))
    .optional(),
});

export function ConciergeListingReview({
  property,
  phone,
  onPublish,
  onRefresh,
  canPublish,
  publishing,
}: {
  property: string;
  phone: string | null;
  onPublish: () => void;
  onRefresh: () => Promise<void>;
  canPublish: boolean;
  publishing: boolean;
}) {
  const [review, setReview] = useState<z.infer<typeof status>>();
  const [prepared, setPrepared] = useState<z.infer<typeof collectionReceipt>>();
  const [issue, setIssue] = useState("");
  const [copied, setCopied] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);
  const [checkedAt, setCheckedAt] = useState<Date>();
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc("admin_concierge_listing_status", { property }).then(({ data, error }) => {
      if (!active) return;
      const parsed = status.safeParse(data);
      setReview(parsed.success ? parsed.data : undefined);
      setLoaded(!error);
      setChecking(false);
      if (!error) setCheckedAt(new Date());
      if (error) setIssue("Could not load the Owner review.");
    });
    return () => {
      active = false;
    };
  }, [property, version]);
  const link =
    prepared &&
    (!review || prepared.id === review.id) &&
    !review?.stale &&
    !review?.revoked &&
    !review?.recipient_changed &&
    (!review || Date.parse(review.expires_at) > Date.now())
      ? `${productionOrigin}/listing-review/${prepared.id}#${prepared.token}`
      : "";
  const recipient = normalizeWhatsAppRecipient(phone ?? "");
  const whatsApp =
    link && recipient
      ? whatsappDraft(
          recipient,
          `Please review your draft listing and confirm permission to publish it: ${link}`,
        )
      : null;
  const expired = review ? Date.parse(review.expires_at) <= Date.now() : false;
  const replacementNeeded = Boolean(
    review && (expired || review.revoked || review.recipient_changed),
  );
  const approved =
    loaded &&
    review?.status === "approved" &&
    !review.stale &&
    !review.revoked &&
    !review.recipient_changed;
  async function refreshDraft() {
    if (
      !review ||
      (!review.stale && review.status !== "changes_requested") ||
      replacementNeeded ||
      busy
    )
      return;
    setBusy(true);
    setIssue("");
    setCopied(false);
    try {
      const result = await supabase.rpc("admin_refresh_concierge_listing_review", { property });
      if (result.error) throw result.error;
      reload((current) => current + 1);
    } catch {
      setIssue(
        "Unable to update the existing review. If the link has expired or its recipient changed, prepare a replacement.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="owner-review"
      className="my-4 scroll-mt-24 space-y-3 rounded-xl border bg-card p-4"
    >
      <h2 className="text-lg font-semibold text-primary">Owner review</h2>
      <p className="text-sm text-muted-foreground">
        This property-specific private link opens the saved draft for the Owner to verify, request
        corrections or approve. It is separate from their optional account setup link.
      </p>
      {recipient && loaded && !review && (
        <Button asChild variant="outline" size="sm">
          <a
            href={
              whatsappDraft(
                recipient,
                "Hello! Nimra Properties has received your property listing details. We are preparing your saved draft and will send a private review link shortly.",
              ) ?? undefined
            }
            target="_blank"
            rel="noreferrer"
          >
            Acknowledge listing on WhatsApp
          </a>
        </Button>
      )}
      {!loaded && !issue && (
        <p role="status" className="text-sm">
          Checking review status…
        </p>
      )}
      {loaded && !review && (
        <p className="text-sm text-muted-foreground">No review prepared yet.</p>
      )}
      {review && (
        <div className="space-y-1 rounded-lg border border-primary/15 bg-secondary/30 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Owner response status
          </p>
          <p role="status" className="text-sm font-semibold text-primary">
            {replacementNeeded
              ? "Link expired, revoked or the Owner changed. A replacement link is needed."
              : review.stale
                ? "Draft updated. Refresh the existing review below; the Owner can reopen the same link."
                : review.status === "approved"
                  ? "Owner submitted this draft for Admin review"
                  : review.status === "changes_requested"
                    ? "Owner requested changes"
                    : "Awaiting Owner response"}
          </p>
          {review.responded_at && (
            <p className="text-xs text-muted-foreground">
              Owner responded: {new Date(review.responded_at).toLocaleString("en-IN")}
            </p>
          )}
          {checkedAt && (
            <p role="status" className="text-xs text-muted-foreground">
              {checking
                ? "Checking for a new response..."
                : "Last checked: " + checkedAt.toLocaleTimeString("en-IN")}
            </p>
          )}
        </div>
      )}
      {review && (
        <div className="flex flex-wrap gap-2">
          {!review.stale && !replacementNeeded && (
            <Button asChild type="button">
              <a href={`/listing-review/${review.id}`} target="_blank" rel="noreferrer">
                <Eye aria-hidden="true" /> View Admin preview
              </a>
            </Button>
          )}
          {(review.stale || review.status === "changes_requested") && !replacementNeeded && (
            <Button type="button" disabled={busy} onClick={() => void refreshDraft()}>
              {busy
                ? "Updating…"
                : review.stale
                  ? "Update review draft (keep same link)"
                  : "Request review again (same link)"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={checking || busy}
            onClick={() => {
              setIssue("");
              setChecking(true);
              setLoaded(false);
              reload((value) => value + 1);
              void onRefresh();
            }}
          >
            <RefreshCw className={checking ? "animate-spin" : undefined} aria-hidden="true" />
            {checking ? "Checking..." : "Check for Owner response"}
          </Button>
        </div>
      )}
      {review && (
        <p className="text-xs text-muted-foreground">
          The Admin preview is read-only. Share the private Owner review link instead. Checking for
          a response updates this status and reloads the saved property details.
        </p>
      )}
      {review?.owner_changes && Object.keys(review.owner_changes).length > 0 && (
        <details className="rounded-lg border p-3" open>
          <summary className="cursor-pointer font-medium text-primary">
            Owner updates for your review ({Object.keys(review.owner_changes).length})
          </summary>
          <div className="mt-3 space-y-2">
            {Object.entries(review.owner_changes).map(([key, change]) => (
              <div key={key} className="rounded border bg-background p-2 text-sm">
                <p className="font-medium capitalize">{key.replaceAll("_", " ")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Previous</p>
                    <p className="break-words">
                      {typeof change.before === "object"
                        ? JSON.stringify(change.before)
                        : String(change.before ?? "Not provided")}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Owner submitted</p>
                    <p className="break-words">
                      {typeof change.after === "object"
                        ? JSON.stringify(change.after)
                        : String(change.after ?? "Not provided")}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
      {review?.corrections && (
        <p className="whitespace-pre-wrap break-words text-sm">{review.corrections}</p>
      )}
      {issue && (
        <p role="alert" className="text-sm text-destructive">
          {issue}
        </p>
      )}
      {review && !replacementNeeded && !link && (
        <p className="text-sm text-muted-foreground">
          The previously shared WhatsApp link remains the same. Reuse it from that conversation. If
          it was lost or compromised, explicitly replace it below.
        </p>
      )}
      <details
        className="rounded-lg border bg-background p-3"
        open={!review || replacementNeeded ? true : undefined}
      >
        <summary className="cursor-pointer font-medium text-primary">
          {review
            ? "Replace private link (only if lost, expired or insecure)"
            : "Prepare private review link"}
        </summary>
        <form
          className="mt-2 space-y-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            if (!new FormData(event.currentTarget).has("verified")) return;
            if (
              review &&
              !window.confirm(
                "Replace this private link? The previously shared link will stop working. Normal draft updates do not require replacement.",
              )
            )
              return;
            const verification =
              "Administrator verified the Owner, contact number and authority to list.";
            setIssue("");
            setBusy(true);
            try {
              const result = await supabase.rpc("prepare_concierge_listing_review", {
                property,
                verification,
              });
              const parsed = collectionReceipt.safeParse(result.data);
              if (result.error || !parsed.success)
                setIssue("Could not prepare a review. Check the Owner link and draft status.");
              else {
                setPrepared(parsed.data);
                reload((current) => current + 1);
              }
            } catch {
              setIssue("The connection was interrupted. Refresh to check the review.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="text-sm text-muted-foreground">
            Confirm the Owner’s identity, phone number and authority to list before sharing.
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="verified" required />
            <span>I have verified this contact.</span>
          </label>
          <Button disabled={busy || !loaded}>
            {busy ? "Preparing…" : review ? "Replace review link" : "Prepare review link"}
          </Button>
        </form>
      </details>
      {link && (
        <div className="space-y-2">
          <p className="break-all select-all text-xs text-muted-foreground">{link}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void navigator.clipboard.writeText(link).then(
                () => {
                  setCopied(true);
                  setIssue("");
                },
                () => setIssue("Select and copy the private link above."),
              )
            }
          >
            Copy private Owner review link
          </Button>
          {copied && (
            <p role="status" className="text-sm">
              Private review link copied.
            </p>
          )}
          {whatsApp && (
            <Button asChild variant="outline">
              <a href={whatsApp} target="_blank" rel="noreferrer">
                Share Owner review via WhatsApp
              </a>
            </Button>
          )}
        </div>
      )}
      <div className="space-y-2 border-t pt-4">
        <h3 className="font-semibold text-primary">Final approval and publication</h3>
        <p className="text-sm text-muted-foreground">
          {approved
            ? canPublish
              ? "Owner approved the current draft. Confirm the details and photos, then publish when ready."
              : "Owner approved the draft, but an asking price is still required. Editing the draft requires a fresh review."
            : review?.status === "changes_requested"
              ? "Review requested corrections, edit and save the draft, then update the existing review draft. The Owner can reopen their same link."
              : "Wait for approval of this exact saved draft before publishing. Check for an Owner response when they reply."}
        </p>
        <Button type="button" disabled={!approved || !canPublish || publishing} onClick={onPublish}>
          {publishing ? "Publishing…" : "Publish approved property"}
        </Button>
      </div>
    </section>
  );
}
