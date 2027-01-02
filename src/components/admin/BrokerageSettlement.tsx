import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const schema = z.object({
  seeker: z.string(),
  acceptance: z.string(),
  properties: z.array(
    z.object({ id: z.string(), title: z.string(), reference: z.string(), purpose: z.string() }),
  ),
  payments: z.array(
    z.object({
      id: z.string(),
      reference: z.string(),
      amount_paise: z.number(),
      verified_at: z.string(),
    }),
  ),
  settlements: z.array(
    z.object({
      id: z.string(),
      reference: z.string(),
      property_reference: z.string(),
      owner_due: z.number(),
      cancelled_after_closure_at: z.string().nullable().optional(),
      seeker_due: z.number(),
      adjustment: z.number(),
      excess: z.number(),
    }),
  ),
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const inPaise = (value: FormDataEntryValue | null) => Math.round(Number(value) * 100);
const dateInIst = (value: FormDataEntryValue | null) =>
  new Date(String(value) + ":00+05:30").toISOString();

export function BrokerageSettlement({ appointment }: { appointment: string }) {
  const [data, setData] = useState<z.infer<typeof schema> | null>(null);
  const [property, setProperty] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void supabase.rpc("brokerage_settlement_context", { appointment }).then(({ data, error }) => {
      if (!active) return;
      const parsed = schema.safeParse(data);
      setData(parsed.success ? parsed.data : null);
      setError(Boolean(error));
    });
    return () => {
      active = false;
    };
  }, [appointment, version]);

  async function save(action: () => PromiseLike<{ error: unknown }>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await action();
      if (error)
        toast.error(
          "Could not save the settlement. Review the amounts, dates and eligible payments.",
        );
      else {
        toast.success(success);
        reload((value) => value + 1);
      }
    } catch {
      toast.error("Check the entered date and time.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert">Could not load brokerage records.</p>;
  if (!data) return null;
  const selectedProperty = data.properties.find(({ id }) => id === property);
  const kind = selectedProperty?.purpose === "sell" ? "resale" : "rental";
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold text-primary">Brokerage settlement</h3>
      {data.settlements.map((settlement) => (
        <details key={settlement.id} className="rounded border p-3">
          <summary className="cursor-pointer font-medium">
            {settlement.reference} · {settlement.property_reference}
          </summary>
          <div className="mt-2 space-y-2">
            {!settlement.cancelled_after_closure_at && (
              <p>
                Owner due {money.format(settlement.owner_due / 100)} · Seeker due{" "}
                {money.format(settlement.seeker_due / 100)}
              </p>
            )}
            <p>Visit fee adjustment {money.format(settlement.adjustment / 100)}</p>
            {!!settlement.excess && (
              <p>Excess fees for review: {money.format(settlement.excess / 100)}</p>
            )}
            {settlement.cancelled_after_closure_at && (
              <p className="text-sm font-medium">
                Cancelled after closure. Review refund in Deals and brokerage; do not record further
                receipts.
              </p>
            )}
            {!settlement.cancelled_after_closure_at &&
              (settlement.owner_due > 0 || settlement.seeker_due > 0) && (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    void save(
                      () =>
                        supabase.rpc("record_brokerage_receipt", {
                          settlement: settlement.id,
                          party: String(form.get("party")),
                          paid_paise: inPaise(form.get("paid")),
                          reference: String(form.get("reference")),
                          received: dateInIst(form.get("received")),
                        }),
                      "Brokerage receipt recorded",
                    );
                  }}
                >
                  <label className="block">
                    <span>Payer</span>
                    <select
                      name="party"
                      className="block h-10 w-full rounded border bg-background px-3 pr-9"
                      required
                    >
                      {settlement.seeker_due > 0 && <option value="seeker">Property Seeker</option>}
                      {settlement.owner_due > 0 && <option value="owner">Property Owner</option>}
                    </select>
                  </label>
                  <label className="block">
                    Verified amount received (₹)
                    <Input name="paid" type="number" min="0.01" step="0.01" required />
                  </label>
                  <label className="block">
                    Receipt reference
                    <Input name="reference" required maxLength={35} />
                  </label>
                  <label className="block">
                    Received at (IST)
                    <Input name="received" type="datetime-local" required />
                  </label>
                  <Button disabled={busy}>Record brokerage receipt</Button>
                </form>
              )}
          </div>
        </details>
      ))}
      <details className="rounded border p-3">
        <summary className="cursor-pointer font-medium">Close a brokerage transaction</summary>
        <form
          className="mt-2 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void save(
              () =>
                supabase.rpc("close_brokerage_settlement", {
                  property,
                  seeker: data.seeker,
                  kind,
                  value_paise: inPaise(form.get("value")),
                  base_rent: kind === "rental" ? inPaise(form.get("base")) : null,
                  closed: dateInIst(form.get("closed")),
                  accepted_booking: data.acceptance,
                  eligible_payments: form.getAll("payments").map(String),
                  notes: String(form.get("notes")),
                }),
              "Brokerage settlement created",
            );
          }}
        >
          <label className="block">
            <span>Final property</span>
            <select
              className="block h-10 w-full rounded border bg-background px-3 pr-9"
              value={property}
              onChange={(event) => setProperty(event.target.value)}
              required
            >
              <option value="">Choose a property</option>
              {data.properties.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.reference} · {item.title}
                </option>
              ))}
            </select>
          </label>
          {selectedProperty && (
            <>
              <label className="block">
                Final agreed transaction value (₹)
                <Input name="value" type="number" min="0.01" step="0.01" required />
              </label>
              {kind === "rental" && (
                <label className="block">
                  Monthly base rent excluding separate charges (₹)
                  <Input name="base" type="number" min="0.01" step="0.01" required />
                  <span className="mt-1 block text-sm text-muted-foreground">
                    Historical paid-visit terms apply to this settlement before eligible visit
                    payments are credited. Owner brokerage is zero.
                  </span>
                </label>
              )}
              <label className="block">
                Closed at (IST)
                <Input name="closed" type="datetime-local" required />
              </label>
              {!!data.payments.length && (
                <fieldset className="space-y-2 border-t pt-2">
                  <legend className="font-medium">Verified visit payments from this search</legend>
                  {data.payments.map((payment) => (
                    <label key={payment.id} className="flex gap-2">
                      <input type="checkbox" name="payments" value={payment.id} />
                      {payment.reference} · {money.format(payment.amount_paise / 100)}
                    </label>
                  ))}
                </fieldset>
              )}
              <label className="block">
                Settlement and search notes
                <Textarea name="notes" minLength={5} maxLength={2000} required />
              </label>
              <Button disabled={busy}>Close transaction</Button>
            </>
          )}
        </form>
      </details>
    </section>
  );
}
