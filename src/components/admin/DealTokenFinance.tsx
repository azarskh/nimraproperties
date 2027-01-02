import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { tokenPartyFinanceSchema } from "@/lib/deal-brokerage";
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const format = (v: number) => money.format(v / 100);
const date = (value: FormDataEntryValue | null) => new Date(String(value) + "+05:30").toISOString();
const categoryLabels: Record<string, string> = {
  customer_cancelled: "Paying customer cancelled",
  nimra_fault: "Nimra was responsible",
  other_party_fault: "Other party was responsible",
  title_financing_documentation: "Title, financing or documentation issue",
  statutory_exception: "Statutory rights or legal exception",
  other: "Other / exceptional circumstances",
};
type Finance = z.infer<typeof tokenPartyFinanceSchema>;
type Run = (action: () => PromiseLike<{ error: unknown }>, label: string) => Promise<void>;
export function DealTokenFinance({
  deal,
  status,
  tokenConfirmed,
  tokenEvidence,
  policyVersion,
  responsibleParty,
  finance,
  busy,
  run,
}: {
  deal: string;
  status: string;
  tokenConfirmed: string | null;
  tokenEvidence: string | null;
  policyVersion: string | null;
  responsibleParty: string | null;
  finance: Finance[];
  busy: boolean;
  run: Run;
}) {
  const cancelled = status === "lost" || status === "cancelled_after_closure";
  const v3 = policyVersion === "2027-01-03-v3";
  const nextParty =
    (cancelled
      ? (finance.find((item) => item.paid > 0 && !item.review) ??
        finance.find((item) => item.review && item.review.refund > 0 && !item.review.refunded_at))
      : finance.find((item) => item.paid < item.fee)
    )?.party ??
    finance[0]?.party ??
    "seeker";
  return (
    <section className="space-y-4">
      <h4 className="font-semibold text-primary">Token-stage brokerage</h4>
      <p className="text-sm text-muted-foreground">
        The property token is paid directly between the parties. Nimra records evidence only; it
        does not hold the token or transfer money.
      </p>
      {tokenConfirmed ? (
        <p className="text-sm">
          Token documented:{" "}
          {new Date(tokenConfirmed).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST ·{" "}
          {tokenEvidence}
        </p>
      ) : status === "agreement_recorded" ? (
        <details open>
          <summary className="cursor-pointer font-medium text-primary">
            Record separate token arrangement
          </summary>
          <form
            className="mt-2 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(
                () =>
                  supabase.rpc("record_concierge_deal_token", {
                    deal,
                    evidence: String(f.get("evidence")),
                    confirmed: date(f.get("confirmed")),
                  }),
                "Token evidence recorded. Brokerage is now due.",
              );
            }}
          >
            <label className="block text-sm">
              Actual date and time (IST)
              <Input name="confirmed" type="datetime-local" required />
            </label>
            <label className="block text-sm">
              Direct-party token evidence reference
              <Input name="evidence" minLength={8} maxLength={400} required />
            </label>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" required />I verified both parties’ written agreement and the
              direct token arrangement.
            </label>
            <Button disabled={busy}>Record token evidence</Button>
          </form>
        </details>
      ) : (
        <p className="text-sm">
          Both written agreements must be recorded before confirming the token stage.
        </p>
      )}
      {status === "closed" && (
        <details>
          <summary className="cursor-pointer font-medium text-primary">
            Record cancellation after closure
          </summary>
          <form
            className="mt-2 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(
                () =>
                  supabase.rpc("admin_cancel_closed_concierge_deal", {
                    deal,
                    cancelled: date(f.get("cancelled")),
                    reason: String(f.get("reason")),
                  }),
                "Later cancellation recorded. Original closure and receipts are preserved.",
              );
            }}
          >
            <label className="block text-sm">
              Actual cancellation date and time (IST)
              <Input name="cancelled" type="datetime-local" required />
            </label>
            <label className="block text-sm">
              Reason and evidence
              <Textarea name="reason" minLength={5} maxLength={2000} required />
            </label>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" required />I confirmed the closed transaction was subsequently
              cancelled. Refunds will be reviewed separately.
            </label>
            <Button disabled={busy}>Record later cancellation</Button>
          </form>
        </details>
      )}
      {status === "cancelled_after_closure" && (
        <p className="text-sm font-medium">
          Cancelled after closure. Original transaction and receipts are preserved; review the
          actual payments below.
        </p>
      )}
      {v3 &&
        cancelled &&
        (responsibleParty ? (
          <p className="text-sm font-medium">
            Reviewed cancellation responsibility:{" "}
            {responsibleParty === "exception"
              ? "Valid reason / statutory exception"
              : responsibleParty}
            . Only a responsible paying party may have up to 15% of actual brokerage retained;
            innocent parties get full refund.
          </p>
        ) : (
          <details open>
            <summary className="cursor-pointer font-medium text-primary">
              Review who was responsible for cancellation
            </summary>
            <form
              className="mt-2 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void run(
                  () =>
                    supabase.rpc("admin_record_deal_cancellation_responsibility", {
                      deal,
                      responsible_party: String(f.get("responsible")),
                      evidence: String(f.get("evidence")),
                    }),
                  "Cancellation responsibility recorded. Review each actual payment separately.",
                );
              }}
            >
              <p className="text-sm">
                Only record an unjustified responsible party after reviewing evidence. Choose valid
                reason / statutory exception where the cancellation is justified or retention is not
                appropriate.
              </p>
              <label className="block text-sm">
                Reviewed responsibility
                <select
                  name="responsible"
                  className="w-full rounded border bg-background p-2"
                  defaultValue=""
                  required
                >
                  <option value="" disabled>
                    Choose after review
                  </option>
                  <option value="owner">Owner cancelled without valid reason</option>
                  <option value="seeker">Seeker cancelled without valid reason</option>
                  <option value="nimra">Nimra responsible</option>
                  <option value="exception">Valid reason / statutory exception</option>
                </select>
              </label>
              <label className="block text-sm">
                Evidence and reasoning
                <Textarea name="evidence" minLength={8} maxLength={1000} required />
              </label>
              <label className="flex gap-2 text-sm">
                <input type="checkbox" required />I reviewed the reason, supporting evidence and
                statutory exceptions before recording responsibility. This is not an automatic
                deduction or account suspension.
              </label>
              <Button disabled={busy}>Record reviewed responsibility</Button>
            </form>
          </details>
        ))}
      {finance.length > 0 && (
        <Tabs defaultValue={nextParty} className="space-y-2 min-w-0">
          <TabsList aria-label="Brokerage by party" className="h-10 w-full justify-start">
            {finance.map((item) => (
              <TabsTrigger key={item.party} value={item.party} className="capitalize flex-1">
                {item.party}
              </TabsTrigger>
            ))}
          </TabsList>
          {finance.map((item) => (
            <TabsContent key={item.party} value={item.party} className="space-y-3">
              <h5 className="font-medium capitalize">{item.party}</h5>
              <p className="text-sm">
                Brokerage {format(item.fee)} · Received {format(item.paid)}
              </p>
              {!cancelled && (
                <p className="text-sm">
                  {tokenConfirmed
                    ? `Outstanding ${format(Math.max(0, item.fee - item.paid))}`
                    : "Not yet due"}
                </p>
              )}
              {status === "agreement_recorded" && tokenConfirmed && item.fee > item.paid && (
                <details open>
                  <summary className="cursor-pointer text-sm font-medium text-primary">
                    Record verified brokerage receipt
                  </summary>
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void run(
                        () =>
                          supabase.rpc("record_concierge_token_brokerage", {
                            deal,
                            party: item.party,
                            paid_paise: Math.round(Number(f.get("amount")) * 100),
                            reference: String(f.get("reference")),
                            received: date(f.get("received")),
                          }),
                        "Actual brokerage receipt recorded.",
                      );
                    }}
                  >
                    <label className="block text-sm">
                      Amount received (₹)
                      <Input
                        name="amount"
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={(item.fee - item.paid) / 100}
                        required
                      />
                    </label>
                    <label className="block text-sm">
                      Receipt / transaction reference
                      <Input name="reference" minLength={8} maxLength={35} required />
                    </label>
                    <label className="block text-sm">
                      Received date and time (IST)
                      <Input name="received" type="datetime-local" required />
                    </label>
                    <label className="flex gap-2 text-sm">
                      <input type="checkbox" required />I checked the actual amount received.
                    </label>
                    <Button disabled={busy}>Record receipt</Button>
                  </form>
                </details>
              )}
              {cancelled && item.paid === 0 && (
                <p className="text-sm">No brokerage paid. No refund to process.</p>
              )}
              {cancelled && item.paid > 0 && !item.review && (!v3 || responsibleParty) && (
                <details open>
                  <summary className="cursor-pointer text-sm font-medium text-primary">
                    Review cancellation and refund
                  </summary>
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void run(
                        () =>
                          supabase.rpc("review_concierge_token_refund", {
                            deal,
                            party: item.party,
                            category: String(f.get("category")),
                            reason: String(f.get("reason")),
                            evidence: String(f.get("evidence")),
                            retain_paise: Math.round(Number(f.get("retain")) * 100),
                          }),
                        "Refund review saved. No money has been transferred.",
                      );
                    }}
                  >
                    <p className="text-xs">
                      {v3
                        ? "Reviewed cap, up to 15% of the responsible party’s actual paid brokerage"
                        : "Normal maximum proposed retention"}{" "}
                      {format(Math.min(item.paid, item.retention_cap))}. Exceptions require separate
                      review and no automatic retention. Verify statutory rights and legal advice
                      before approving.
                    </p>
                    <label className="block text-sm">
                      Cancellation circumstances
                      <select
                        className="w-full rounded border bg-background p-2"
                        name="category"
                        required
                        defaultValue=""
                      >
                        <option value="" disabled>
                          Choose circumstances
                        </option>
                        {Object.entries(categoryLabels).map(([v, t]) => (
                          <option key={v} value={v}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm">
                      Reviewed amount to retain (₹)
                      <Input
                        name="retain"
                        type="number"
                        min="0"
                        max={Math.min(item.paid, item.retention_cap) / 100}
                        step="0.01"
                        required
                      />
                    </label>
                    <label className="block text-sm">
                      Reason and legal/exception review
                      <Textarea name="reason" required minLength={5} maxLength={2000} />
                    </label>
                    <label className="block text-sm">
                      Supporting review evidence reference
                      <Input name="evidence" minLength={8} maxLength={400} required />
                    </label>
                    <label className="flex gap-2 text-sm">
                      <input type="checkbox" required />I reviewed the circumstances, evidence and
                      applicable legal rights. This records a decision, not a deduction.
                    </label>
                    <Button disabled={busy}>Record reviewed refund decision</Button>
                  </form>
                </details>
              )}
              {item.review && (
                <>
                  <p className="text-sm">
                    Reviewed retention {format(item.review.retain)} · Approved refund{" "}
                    {format(item.review.refund)}
                  </p>
                  {item.review.refunded_at ? (
                    <p className="text-sm">Refund recorded as paid.</p>
                  ) : item.review.refund === 0 ? (
                    <p className="text-sm">No approved refund due.</p>
                  ) : (
                    <details open>
                      <summary className="cursor-pointer text-sm font-medium text-primary">
                        Record completed refund payment
                      </summary>
                      <form
                        className="mt-2 space-y-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void run(
                            () =>
                              supabase.rpc("record_concierge_token_refund", {
                                deal,
                                party: item.party,
                                reference: String(f.get("reference")),
                                refunded: date(f.get("refunded")),
                              }),
                            "Actual refund payment recorded.",
                          );
                        }}
                      >
                        <p className="text-sm">
                          Approved refund {format(item.review.refund)}. Complete it outside Nimra
                          first.
                        </p>
                        <label className="block text-sm">
                          Refund transaction reference
                          <Input name="reference" minLength={8} maxLength={35} required />
                        </label>
                        <label className="block text-sm">
                          Paid date and time (IST)
                          <Input name="refunded" type="datetime-local" required />
                        </label>
                        <label className="flex gap-2 text-sm">
                          <input type="checkbox" required />I verified this refund was actually
                          paid.
                        </label>
                        <Button disabled={busy}>Record paid refund</Button>
                      </form>
                    </details>
                  )}
                </>
              )}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </section>
  );
}
