import { DealAcknowledgementDraft, dealMessageContactSchema } from "./DealAcknowledgementDraft";
import { DealTokenFinance } from "./DealTokenFinance";
import { tokenPartyFinanceSchema } from "@/lib/deal-brokerage";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { MoreHorizontal } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/ui/status-badge";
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

type Deal = z.infer<typeof dealSchema>;
type DealPanel = "agreement" | "finance" | "outcome" | "communications";
function nextDealAction(deal: Deal): { panel: DealPanel; label: string } {
  if (deal.status === "awaiting_agreement")
    return { panel: "agreement", label: "Record agreement" };
  if (deal.status === "agreement_recorded") {
    if (deal.brokerage_stage === "token" && !deal.token_confirmed_at)
      return { panel: "finance", label: "Record token arrangement" };
    if (!fullyVerified(deal)) return { panel: "finance", label: "Record brokerage receipts" };
    return { panel: "outcome", label: "Record outcome" };
  }
  if (
    deal.brokerage_stage === "token" &&
    ["lost", "cancelled_after_closure"].includes(deal.status)
  ) {
    const finance = [deal.owner_finance, deal.seeker_finance].filter(Boolean);
    if (deal.brokerage_policy_version === "2027-01-03-v3" && !deal.cancellation_responsibility)
      return { panel: "finance", label: "Review cancellation" };
    if (finance.some((f) => f && f.paid > 0 && !f.review))
      return { panel: "finance", label: "Review refund" };
    if (finance.some((f) => f && f.review && f.review.refund > 0 && !f.review.refunded_at))
      return { panel: "finance", label: "Record refund payment" };
  }
  return {
    panel: deal.brokerage_stage === "token" ? "finance" : "agreement",
    label: "View deal record",
  };
}
const panelLabels: Record<DealPanel, string> = {
  agreement: "Agreement",
  finance: "Token, brokerage & refunds",
  outcome: "Deal outcome",
  communications: "Share updates",
};
function permittedPanels(deal: Deal): DealPanel[] {
  return [
    "agreement",
    ...(deal.brokerage_stage === "token" ? ["finance" as const] : []),
    ...(["awaiting_agreement", "agreement_recorded"].includes(deal.status)
      ? ["outcome" as const]
      : []),
    ...(deal.brokerage_stage === "token" && deal.parties.length === 2
      ? ["communications" as const]
      : []),
  ];
}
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
  const [focused, setFocused] = useState<{ id: string; panel: DealPanel }>();
  const [startOpen, setStartOpen] = useState(false);
  const selectedDeal = items?.find((deal) => deal.id === focused?.id);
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

  async function run(
    action: () => PromiseLike<{ error: unknown }>,
    label: string,
    onSuccess?: () => void,
  ) {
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
        onSuccess?.();
      }
    } catch {
      setNotice({ error: true, text: "The connection was interrupted. Refresh before retrying." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-primary">Deals & payments ({items?.length ?? 0})</h2>
        {!closed && properties.length > 0 && (
          <Button onClick={() => setStartOpen(true)}>Start new deal</Button>
        )}
      </div>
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
      <div className="grid gap-3 xl:grid-cols-2 items-start">
        {items?.map((deal) => {
          const next = nextDealAction(deal);
          return (
            <article key={deal.id} className="rounded-xl border bg-card p-4 space-y-3 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold text-primary break-words">
                    {deal.property_reference}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {deal.reference} · {deal.transaction_kind === "rental" ? "Rental" : "Sale"}
                  </p>
                </div>
                <StatusBadge status={labels[deal.status] ?? deal.status} />
              </div>
              <dl className="grid gap-3 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">
                    {deal.transaction_kind === "rental"
                      ? "Agreed monthly rent"
                      : "Agreed sale price"}
                  </dt>
                  <dd className="font-medium">{money.format(deal.final_value_paise / 100)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Written agreement</dt>
                  <dd>{deal.parties.length} of 2 recorded</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Seeker brokerage</dt>
                  <dd>
                    {money.format(deal.seeker_fee_paise / 100)}
                    {deal.seeker_finance && (
                      <span className="block text-xs text-muted-foreground">
                        Received {money.format(deal.seeker_finance.paid / 100)}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Owner brokerage</dt>
                  <dd>
                    {money.format(deal.owner_fee_paise / 100)}
                    {deal.owner_finance && (
                      <span className="block text-xs text-muted-foreground">
                        Received {money.format(deal.owner_finance.paid / 100)}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-2 items-center justify-end border-t pt-3">
                <Button size="sm" onClick={() => setFocused({ id: deal.id, panel: next.panel })}>
                  {next.label}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon"
                      variant="outline"
                      className="size-9"
                      aria-label={"More actions for " + deal.reference}
                    >
                      <MoreHorizontal className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {permittedPanels(deal).map((panel) => (
                      <DropdownMenuItem
                        key={panel}
                        onSelect={() => setFocused({ id: deal.id, panel })}
                      >
                        {panelLabels[panel]}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </article>
          );
        })}
      </div>
      <Sheet
        open={Boolean(selectedDeal && focused)}
        onOpenChange={(open) => {
          if (!open) setFocused(undefined);
        }}
      >
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
          {selectedDeal &&
            focused &&
            [selectedDeal].map((deal) => (
              <div key={deal.id} className="space-y-4">
                <SheetHeader className="pr-8 text-left">
                  <SheetTitle>
                    {deal.reference} · {deal.property_reference}
                  </SheetTitle>
                  <SheetDescription>
                    {panelLabels[focused.panel]} · {labels[deal.status] ?? deal.status}
                  </SheetDescription>
                </SheetHeader>
                {notice && (
                  <p
                    role={notice.error ? "alert" : "status"}
                    className={notice.error ? "text-sm text-destructive" : "text-sm text-primary"}
                  >
                    {notice.text}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {permittedPanels(deal).map((panel) => (
                    <Button
                      key={panel}
                      size="sm"
                      variant={focused.panel === panel ? "default" : "outline"}
                      aria-pressed={focused.panel === panel}
                      onClick={() => setFocused({ id: deal.id, panel })}
                    >
                      {panelLabels[panel]}
                    </Button>
                  ))}
                </div>
                {focused.panel === "agreement" && (
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-semibold text-primary">Written deal agreement</h4>
                      <span className="text-xs font-medium text-muted-foreground">
                        {deal.parties.length === 2
                          ? "Complete"
                          : deal.parties.length + " of 2 recorded"}
                      </span>
                    </div>
                    {["seeker", "owner"].map((party) => (
                      <p key={party} className="text-sm">
                        <strong className="capitalize">{party}:</strong>{" "}
                        {deal.parties.includes(party) ? "Agreement recorded" : "Awaiting agreement"}
                      </p>
                    ))}
                    {deal.status === "awaiting_agreement" && (
                      <div className="border-t pt-3">
                        <h4 className="font-medium text-primary">Record written acceptance</h4>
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
                            <select
                              name="party"
                              className="w-full rounded-md border bg-background px-3"
                            >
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
                      </div>
                    )}
                  </section>
                )}
                {focused.panel === "finance" && deal.brokerage_stage === "token" && (
                  <div>
                    <DealTokenFinance
                      deal={deal.id}
                      status={deal.status}
                      tokenConfirmed={deal.token_confirmed_at ?? null}
                      tokenEvidence={deal.token_evidence_reference ?? null}
                      policyVersion={deal.brokerage_policy_version ?? null}
                      responsibleParty={deal.cancellation_responsibility ?? null}
                      finance={[deal.owner_finance, deal.seeker_finance].flatMap((f) =>
                        f ? [f] : [],
                      )}
                      busy={busy}
                      run={run}
                    />
                  </div>
                )}
                {focused.panel === "communications" &&
                  deal.brokerage_stage === "token" &&
                  deal.parties.length === 2 && (
                    <section className="space-y-2">
                      <h4 className="font-semibold text-primary">
                        Share agreement or payment updates
                      </h4>
                      <p className="my-2 text-sm text-muted-foreground">
                        These messages concern this deal and its brokerage. Send visit confirmations
                        from the individual visit request instead.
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
                    </section>
                  )}
                {focused.panel === "outcome" &&
                  ["awaiting_agreement", "agreement_recorded"].includes(deal.status) && (
                    <section>
                      <h4 className="font-semibold text-primary">Record deal outcome</h4>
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
                                    ? new Date(
                                        String(values.get("closed")) + "+05:30",
                                      ).toISOString()
                                    : null,
                              }),
                            "Deal outcome recorded.",
                          );
                        }}
                      >
                        <label className="block space-y-1 text-sm">
                          <span>Outcome</span>
                          <select
                            className="w-full rounded-md border bg-background px-3"
                            name="outcome"
                          >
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
                    </section>
                  )}
              </div>
            ))}
        </SheetContent>
      </Sheet>
      {!closed && properties.length > 0 && (
        <Sheet open={startOpen} onOpenChange={setStartOpen}>
          <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
            <SheetHeader className="pr-8 text-left">
              <SheetTitle>Start a new deal</SheetTitle>
              <SheetDescription>
                Only after the Seeker confirms the property and agreed transaction amount.
              </SheetDescription>
            </SheetHeader>
            {notice?.error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {notice.text}
              </p>
            )}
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
                  () => setStartOpen(false),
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
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
