import { tokenPartyFinanceSchema } from "@/lib/deal-brokerage";
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { PublicLayout } from "@/components/public/PublicLayout";
import { Button } from "@/components/ui/button";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";

const agreement = z.object({
  reference: z.string(),
  property_reference: z.string(),
  kind: z.enum(["rental", "resale"]),
  fee: z.number(),
  value: z.number(),
  version: z.string(),
  terms: z.string(),
  status: z.string(),
  role: z.enum(["seeker", "owner"]),
  accepted: z.boolean(),
  brokerage_stage: z.enum(["closure", "token"]).default("closure"),
  token_confirmed_at: z.string().nullable().optional(),
  finance: tokenPartyFinanceSchema.nullable().optional(),
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export const Route = createFileRoute("/deal-agreement/$dealId")({
  head: () => ({
    meta: [
      { title: "Review your deal terms | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: DealAgreement,
});
function DealAgreement() {
  const { dealId } = Route.useParams();
  const [offer, setOffer] = useState<z.infer<typeof agreement> | null>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  useEffect(() => {
    if (visualPreview) return;
    let active = true;
    if (!z.string().uuid().safeParse(dealId).success) {
      setOffer(null);
      return;
    }
    void supabase.rpc("concierge_deal_terms", { deal: dealId }).then(
      ({ data }) => {
        if (!active) return;
        const result = agreement.safeParse(data);
        setOffer(result.success ? result.data : null);
      },
      () => {
        if (active) setOffer(null);
      },
    );
    return () => {
      active = false;
    };
  }, [dealId]);
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Review your deal terms</h1>
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : offer === null ? (
          <div className="space-y-3">
            <p role="alert">
              Open this agreement while signed in to the Seeker or Owner account it belongs to.
            </p>
            <div className="flex gap-2">
              <Button asChild>
                <Link to="/buyer/login" search={{ returnTo: "/deal-agreement/" + dealId }}>
                  Seeker sign-in
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/seller/login">Owner sign-in</Link>
              </Button>
            </div>
          </div>
        ) : !offer ? (
          <p role="status">Loading the agreement…</p>
        ) : (
          <article className="space-y-4 rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold text-primary">
              {offer.reference} · {offer.property_reference}
            </h2>
            <p>
              {offer.kind === "rental" ? "Agreed monthly base rent" : "Agreed sale amount"}{" "}
              {money.format(offer.value / 100)}
            </p>
            <p>
              {offer.brokerage_stage === "token"
                ? "Your brokerage at documented token stage"
                : "Your brokerage at successful closure"}{" "}
              <strong>{money.format(offer.fee / 100)}</strong>
            </p>
            {offer.brokerage_stage === "token" && offer.finance && (
              <div className="space-y-2 rounded-lg border p-3 text-sm">
                <p>Property token is paid directly between parties. Nimra does not hold it.</p>
                <p>
                  {["lost", "cancelled_after_closure"].includes(offer.status)
                    ? offer.status === "cancelled_after_closure"
                      ? "Deal was cancelled after successful closure"
                      : "Deal did not proceed"
                    : offer.token_confirmed_at
                      ? "Token stage documented"
                      : "Brokerage not yet due: both written agreements and token evidence are required."}
                </p>
                <p>Brokerage received: {money.format(offer.finance.paid / 100)}</p>
                {!["lost", "cancelled_after_closure"].includes(offer.status) &&
                  offer.token_confirmed_at && (
                    <p>
                      Outstanding:{" "}
                      {money.format(Math.max(0, offer.finance.fee - offer.finance.paid) / 100)}
                    </p>
                  )}
                {["lost", "cancelled_after_closure"].includes(offer.status) &&
                  offer.finance.paid > 0 &&
                  !offer.finance.review && (
                    <p>
                      Cancellation refund is awaiting individual review. No automatic deduction has
                      been made.
                    </p>
                  )}
                {offer.finance.review && (
                  <p>
                    Reviewed retention: {money.format(offer.finance.review.retain / 100)} · Approved
                    refund: {money.format(offer.finance.review.refund / 100)} ·{" "}
                    {offer.finance.review.refunded_at
                      ? "Paid"
                      : offer.finance.review.refund === 0
                        ? "No refund due"
                        : "Awaiting actual refund payment"}
                  </p>
                )}
              </div>
            )}
            <section className="space-y-2">
              <h3 className="font-semibold text-primary">Agreement {offer.version}</h3>
              <p className="whitespace-pre-wrap break-words text-sm">{offer.terms}</p>
            </section>
            {offer.accepted ? (
              <p role="status">You accepted this version.</p>
            ) : !["awaiting_agreement", "agreement_recorded"].includes(offer.status) ? (
              <p>This agreement is closed.</p>
            ) : (
              <form
                className="space-y-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (busy) return;
                  const form = new FormData(event.currentTarget);
                  setIssue("");
                  setBusy(true);
                  try {
                    const { error } = await supabase.rpc("accept_concierge_deal_terms", {
                      deal: dealId,
                      version: offer.version,
                      accepted: form.has("accepted"),
                    });
                    if (error) setIssue("Could not save. Reload and review the current agreement.");
                    else setOffer({ ...offer, accepted: true });
                  } catch {
                    setIssue("Could not save. Try again.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label className="flex items-start gap-2 text-sm">
                  <input name="accepted" type="checkbox" required className="mt-1" />I reviewed and
                  accept the terms shown for this deal.
                </label>
                {issue && (
                  <p role="alert" className="text-sm text-destructive">
                    {issue}
                  </p>
                )}
                <Button disabled={busy}>{busy ? "Saving…" : "Accept agreement"}</Button>
              </form>
            )}
          </article>
        )}
      </main>
    </PublicLayout>
  );
}
