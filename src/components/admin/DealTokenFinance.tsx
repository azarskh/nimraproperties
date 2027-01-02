import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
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
  finance,
  busy,
  run,
}: {
  deal: string;
  status: string;
  tokenConfirmed: string | null;
  tokenEvidence: string | null;
  finance: Finance[];
  busy: boolean;
  run: Run;
}) {
  const cancelled = status === "lost" || status === "cancelled_after_closure";
  return (
    <section className="space-y-3 rounded-lg border bg-secondary/20 p-3">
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
        <details>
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
      <div className="grid gap-2 sm:grid-cols-2">
        {finance.map((item) => (
          <div key={item.party} className="space-y-2 rounded-md border bg-card p-3">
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
              <details>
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
            {cancelled && item.paid > 0 && !item.review && (
              <details>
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
                    Normal maximum proposed retention{" "}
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
                  <details>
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
                        <input type="checkbox" required />I verified this refund was actually paid.
                      </label>
                      <Button disabled={busy}>Record paid refund</Button>
                    </form>
                  </details>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
