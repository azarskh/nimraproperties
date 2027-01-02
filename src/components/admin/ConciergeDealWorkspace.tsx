import { DealAcknowledgementDraft, dealMessageContactSchema } from "./DealAcknowledgementDraft";
import { DealTokenFinance } from "./DealTokenFinance";
import { tokenPartyFinanceSchema } from "@/lib/deal-brokerage";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const dealSchema = z.object({
  id: z.string(),
  reference: z.string(),
  property_reference: z.string(),
  status: z.string(),
  agreement_version: z.string(),
  owner_fee_paise: z.number(),
  seeker_fee_paise: z.number(),
  final_value_paise: z.number(),
  parties: z.string().array(),
  transaction_kind: z.enum(["rental", "resale"]),
  brokerage_stage: z.enum(["closure", "token"]).default("closure"),
  brokerage_policy_version: z.string().nullable().optional(),
  cancellation_responsibility: z.string().nullable().optional(),
  token_confirmed_at: z.string().nullable().optional(),
  token_evidence_reference: z.string().nullable().optional(),
  owner_finance: tokenPartyFinanceSchema.nullable().optional(),
  seeker_finance: tokenPartyFinanceSchema.nullable().optional(),
  seeker_contact: dealMessageContactSchema.nullable().optional(),
  owner_contact: dealMessageContactSchema.nullable().optional(),
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const fullyVerified = (deal: z.infer<typeof dealSchema>) =>
  deal.brokerage_stage !== "token" ||
  Boolean(
    deal.token_confirmed_at &&
    deal.owner_finance &&
    deal.seeker_finance &&
    deal.owner_finance.paid === deal.owner_finance.fee &&
    deal.seeker_finance.paid === deal.seeker_finance.fee,
  );
const labels: Record<string, string> = {
  awaiting_agreement: "Awaiting agreements",
  agreement_recorded: "Agreements recorded",
  closed: "Successful deal",
  lost: "Did not proceed",
  cancelled_after_closure: "Cancelled after successful closure",
};

export function ConciergeDealWorkspace({
  requirement,
  properties,
  closed,
  onChange,
}: {
  requirement: string;
  properties: { id: string; title: string; locality: string }[];
  closed: boolean;
  onChange: () => void;
}) {
  const [items, setItems] = useState<z.infer<typeof dealSchema>[]>();
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void supabase.rpc("admin_concierge_deals", { requirement }).then(({ data, error }) => {
      if (!active) return;
      const parsed = dealSchema.array().safeParse(data);
      if (parsed.success) setItems(parsed.data);
      if (error) setNotice({ error: true, text: "Deals could not load. Refresh to try again." });
    });
    return () => {
      active = false;
    };
  }, [requirement, version]);

  async function run(action: () => PromiseLike<{ error: unknown }>, label: string) {
    if (busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const { error } = await action();
      if (error)
        setNotice({
          error: true,
          text: "Could not save. Check the agreement, verification and deal status.",
        });
      else {
        setNotice({ error: false, text: label });
        reload((current) => current + 1);
        onChange();
      }
    } catch {
      setNotice({ error: true, text: "The connection was interrupted. Refresh before retrying." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold text-primary">Deal & payments</h2>
      <p className="text-sm text-muted-foreground">
        This is for a confirmed buying or rental decision, not a visit booking. First agree to the
        deal, then verify brokerage and finally record the outcome.
      </p>
      {notice && (
        <p
          role={notice.error ? "alert" : "status"}
          className={notice.error ? "text-sm text-destructive" : "text-sm text-primary"}
        >
          {notice.text}
        </p>
      )}
      {!items && !notice && <p role="status">Loading deals…</p>}
      {items?.length === 0 && <p className="text-sm text-muted-foreground">No deal started yet.</p>}
      {items?.map((deal) => (
        <article className="space-y-4 rounded-xl border p-4" key={deal.id}>
          <h3 className="font-semibold">
            {deal.reference} · {deal.property_reference}
          </h3>
          <p className="text-sm">
            {labels[deal.status]} · Agreement {deal.agreement_version}
          </p>
          <p className="text-sm">
            {deal.transaction_kind === "rental" ? "Agreed monthly base rent" : "Agreed sale amount"}{" "}
            {money.format(deal.final_value_paise / 100)}
          </p>
          <p className="text-sm">
            {deal.brokerage_stage === "token"
              ? "Brokerage at documented token stage"
              : "Brokerage at successful closure"}
            : Seeker {money.format(deal.seeker_fee_paise / 100)} · Owner{" "}
            {money.format(deal.owner_fee_paise / 100)}
          </p>
          {deal.status === "awaiting_agreement" && (
            <p className="text-sm font-medium text-primary">
              Next: record acceptance from{" "}
              {["seeker", "owner"]
                .filter((party) => !deal.parties.includes(party))
                .map((party) => (party === "owner" ? "Owner" : "Seeker"))
                .join(" and ")}
              .
            </p>
          )}
          {deal.status === "agreement_recorded" && (
            <p className="text-sm font-medium text-primary">
              {deal.brokerage_stage === "token" && !deal.token_confirmed_at
                ? "Next: document the direct token arrangement before recording brokerage."
                : !fullyVerified(deal)
                  ? "Next: verify all required brokerage payments in full. Successful closure is blocked until payment is complete."
                  : "Next: record the deal outcome."}
            </p>
          )}
          <section className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-primary">1. Deal agreement</h4>
              <span className="text-xs font-medium text-muted-foreground">
                {deal.parties.length === 2 ? "Complete" : deal.parties.length + " of 2 recorded"}
              </span>
            </div>
            {["seeker", "owner"].map((party) => (
              <p key={party} className="text-sm">
                <strong className="capitalize">{party}:</strong>{" "}
                {deal.parties.includes(party) ? "Agreement recorded" : "Awaiting agreement"}
              </p>
            ))}
            {deal.status === "awaiting_agreement" && (
              <details>
                <summary className="cursor-pointer text-primary underline">
                  Record written acceptance
                </summary>
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const values = new FormData(event.currentTarget);
                    void run(
                      () =>
                        supabase.rpc("record_concierge_deal_agreement", {
                          deal: deal.id,
                          party: String(values.get("party")),
                          evidence: String(values.get("evidence")),
                          accepted_at: new Date(
                            String(values.get("accepted")) + "+05:30",
                          ).toISOString(),
                        }),
                      "Acceptance recorded.",
                    );
                  }}
                >
                  <label className="block space-y-1 text-sm">
                    <span>Party</span>
                    <select name="party" className="w-full rounded-md border bg-background px-3">
                      {["seeker", "owner"]
                        .filter((party) => !deal.parties.includes(party))
                        .map((party) => (
                          <option value={party} key={party}>
                            {party === "seeker" ? "Seeker" : "Owner"}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>Acceptance date and time (IST)</span>
                    <Input name="accepted" type="datetime-local" required />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>Signed document or acknowledgement reference</span>
                    <Input name="evidence" minLength={8} maxLength={400} required />
                  </label>
                  <Button disabled={busy}>Record acceptance</Button>
                </form>
              </details>
            )}
          </section>
          {deal.brokerage_stage === "token" && (
            <details
              className="rounded-lg border p-3"
              open={
                deal.status === "agreement_recorded" || deal.status === "cancelled_after_closure"
              }
            >
              <summary className="cursor-pointer font-semibold text-primary">
                2. Token arrangement, brokerage & refunds
              </summary>
              <div className="mt-3">
                <DealTokenFinance
                  deal={deal.id}
                  status={deal.status}
                  tokenConfirmed={deal.token_confirmed_at ?? null}
                  tokenEvidence={deal.token_evidence_reference ?? null}
                  policyVersion={deal.brokerage_policy_version ?? null}
                  responsibleParty={deal.cancellation_responsibility ?? null}
                  finance={[deal.owner_finance, deal.seeker_finance].flatMap((f) => (f ? [f] : []))}
                  busy={busy}
                  run={run}
                />
              </div>
            </details>
          )}
          {deal.brokerage_stage === "token" && deal.parties.length === 2 && (
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer font-semibold text-primary">
                Share agreement or payment updates
              </summary>
              <p className="my-2 text-sm text-muted-foreground">
                These messages concern this deal and its brokerage. Send visit confirmations from
                the individual visit request instead.
              </p>
              <div className="space-y-2">
                {deal.seeker_contact && deal.seeker_finance && (
                  <DealAcknowledgementDraft
                    contact={deal.seeker_contact}
                    finance={deal.seeker_finance}
                    reference={deal.reference}
                    propertyReference={deal.property_reference}
                    tokenConfirmed={deal.token_confirmed_at ?? null}
                    status={deal.status}
                  />
                )}{" "}
                {deal.owner_contact && deal.owner_finance && (
                  <DealAcknowledgementDraft
                    contact={deal.owner_contact}
                    finance={deal.owner_finance}
                    reference={deal.reference}
                    propertyReference={deal.property_reference}
                    tokenConfirmed={deal.token_confirmed_at ?? null}
                    status={deal.status}
                  />
                )}
              </div>
            </details>
          )}
          {["awaiting_agreement", "agreement_recorded"].includes(deal.status) && (
            <details
              className="rounded-lg border p-3"
              open={deal.status === "agreement_recorded" && fullyVerified(deal)}
            >
              <summary className="cursor-pointer font-semibold text-primary">
                3. Record deal outcome
              </summary>
              <form
                className="mt-2 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const values = new FormData(event.currentTarget);
                  const outcome = String(values.get("outcome"));
                  if (outcome === "closed" && !fullyVerified(deal)) {
                    setNotice({
                      error: true,
                      text: "Verify the full brokerage from every fee-bearing party before successful closure.",
                    });
                    return;
                  }
                  void run(
                    () =>
                      supabase.rpc("resolve_concierge_deal", {
                        deal: deal.id,
                        outcome,
                        notes: String(values.get("notes")),
                        closed:
                          outcome === "closed" && values.get("closed")
                            ? new Date(String(values.get("closed")) + "+05:30").toISOString()
                            : null,
                      }),
                    "Deal outcome recorded.",
                  );
                }}
              >
                <label className="block space-y-1 text-sm">
                  <span>Outcome</span>
                  <select className="w-full rounded-md border bg-background px-3" name="outcome">
                    <option value="lost">Did not proceed</option>
                    {deal.status === "agreement_recorded" && fullyVerified(deal) && (
                      <option value="closed">Successfully closed</option>
                    )}
                  </select>
                </label>
                {deal.status === "agreement_recorded" && (
                  <label className="block space-y-1 text-sm">
                    <span>Closing date and time (IST, for successful deals)</span>
                    <Input name="closed" type="datetime-local" />
                  </label>
                )}
                <label className="block space-y-1 text-sm">
                  <span>Private staff note</span>
                  <Textarea name="notes" minLength={5} maxLength={2000} required />
                </label>
                <Button disabled={busy}>Save outcome</Button>
              </form>
            </details>
          )}
        </article>
      ))}
      {!closed && properties.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold text-primary">Start a new deal</summary>
          <form
            className="mt-3 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              void run(
                () =>
                  supabase.rpc("prepare_concierge_deal", {
                    requirement,
                    property: String(values.get("property")),
                    consideration_paise: Math.round(Number(values.get("amount")) * 100),
                    version: String(values.get("version")),
                    terms: String(values.get("terms")),
                  }),
                "Agreement prepared. Record both written acceptances before documenting the token stage.",
              );
            }}
          >
            <p className="text-sm text-muted-foreground">
              For new deals: sale brokerage is 2% each below ₹1 crore, or 1% each at ₹1 crore and
              above, from Seeker and Owner; rental brokerage is one full month’s agreed base rent
              from the Seeker only. Existing deals keep their original terms.
            </p>
            <label className="flex items-start gap-2 text-sm">
              <input className="mt-1" type="checkbox" required />
              <span>The Seeker has confirmed they want to proceed with this property.</span>
            </label>
            <label className="block space-y-1 text-sm">
              <span>Related property</span>
              <select
                name="property"
                required
                className="w-full rounded-md border bg-background px-3"
              >
                <option value="">Choose a property</option>
                {properties.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} · {item.locality}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-sm">
              <span>Agreed sale amount or monthly base rent (₹)</span>
              <Input
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                max={1000000000000}
                required
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Approved agreement version</span>
              <Input name="version" maxLength={100} required />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Actual terms from the approved agreement</span>
              <Textarea name="terms" minLength={10} maxLength={17000} required />
            </label>
            <Button disabled={busy}>Start deal and record terms</Button>
          </form>
        </details>
      )}
    </section>
  );
}
