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
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const labels: Record<string, string> = {
  awaiting_agreement: "Awaiting agreements",
  agreement_recorded: "Agreements recorded",
  closed: "Successful deal",
  lost: "Did not proceed",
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
      <h2 className="font-semibold text-primary">Deals and brokerage</h2>
      <p className="text-sm text-muted-foreground">
        Start a deal only when the Seeker chooses to proceed. Record the agreed terms, acceptance
        and final outcome. Brokerage is due only on successful closure.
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
        <article className="space-y-2 rounded-lg border p-3" key={deal.id}>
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
            Brokerage at successful closure: Seeker {money.format(deal.seeker_fee_paise / 100)} ·
            Owner {money.format(deal.owner_fee_paise / 100)}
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
              Next: record the outcome when the deal closes.
            </p>
          )}
          {deal.status === "awaiting_agreement" && (
            <details>
              <summary className="cursor-pointer text-primary underline">
                Record documented acceptance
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
          {["awaiting_agreement", "agreement_recorded"].includes(deal.status) && (
            <details>
              <summary className="cursor-pointer text-primary underline">
                Record deal outcome
              </summary>
              <form
                className="mt-2 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const values = new FormData(event.currentTarget);
                  const outcome = String(values.get("outcome"));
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
                    {deal.status === "agreement_recorded" && (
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
          <summary className="cursor-pointer text-primary underline">Start deal</summary>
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
                "Agreement prepared. Record the documented acceptance of both parties before closing.",
              );
            }}
          >
            <p className="text-sm text-muted-foreground">
              For new deals: resale brokerage is 2% each from Seeker and Owner; rental brokerage is
              one full month’s agreed base rent from the Seeker only. Existing deals keep their
              original terms.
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
              <Textarea name="terms" minLength={10} maxLength={20000} required />
            </label>
            <Button disabled={busy}>Start deal and record terms</Button>
          </form>
        </details>
      )}
    </section>
  );
}
