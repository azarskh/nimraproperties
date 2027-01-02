import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { collectionReceipt, normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";
import { productionOrigin } from "@/lib/production-url";
import { Button } from "@/components/ui/button";

const status = z.object({
  status: z.string(),
  version: z.number(),
  corrections: z.string().nullable(),
  responded_at: z.string().nullable(),
  stale: z.boolean(),
});

export function ConciergeListingReview({
  property,
  phone,
}: {
  property: string;
  phone: string | null;
}) {
  const [review, setReview] = useState<z.infer<typeof status>>();
  const [prepared, setPrepared] = useState<z.infer<typeof collectionReceipt>>();
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void supabase.rpc("admin_concierge_listing_status", { property }).then(({ data, error }) => {
      if (!active) return;
      const parsed = status.safeParse(data);
      setReview(parsed.success ? parsed.data : undefined);
      if (error) setIssue("Could not load the Owner review.");
    });
    return () => {
      active = false;
    };
  }, [property, version]);
  const link = prepared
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
  return (
    <section
      id="owner-review"
      className="my-4 scroll-mt-24 space-y-3 rounded-xl border bg-card p-4"
    >
      <h2 className="font-semibold text-primary">Share saved draft with Owner</h2>
      <p className="text-sm text-muted-foreground">
        This private link opens the saved property details for the Owner to review, correct and
        confirm.
      </p>
      {recipient && (
        <Button asChild variant="outline">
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
      {review && (
        <p className="text-sm">
          Version {review.version} ·{" "}
          {review.stale
            ? "Draft changed. Prepare a new review."
            : review.status === "approved"
              ? "Owner approved this draft"
              : review.status === "changes_requested"
                ? "Owner requested changes"
                : "Awaiting Owner response"}
        </p>
      )}
      {review?.corrections && (
        <p className="whitespace-pre-wrap break-words text-sm">{review.corrections}</p>
      )}
      {issue && (
        <p role="alert" className="text-sm text-destructive">
          {issue}
        </p>
      )}
      <details>
        <summary className="cursor-pointer text-primary underline">
          Prepare private review link
        </summary>
        <form
          className="mt-2 space-y-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            if (!new FormData(event.currentTarget).has("verified")) return;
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
          <Button disabled={busy}>{busy ? "Preparing…" : "Prepare review"}</Button>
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
                () => setIssue("Private review link copied."),
                () => setIssue("Select and copy the private link above."),
              )
            }
          >
            Copy saved draft link
          </Button>
          {whatsApp && (
            <Button asChild variant="outline">
              <a href={whatsApp} target="_blank" rel="noreferrer">
                Share saved draft on WhatsApp
              </a>
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
