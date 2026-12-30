import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const schema = z.array(
  z.object({
    reference: z.string(),
    property_reference: z.string(),
    kind: z.string(),
    closed_at: z.string(),
    fee: z.number(),
    visit_adjustment: z.number(),
    paid: z.number(),
  }),
);
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function SeekerBrokerage() {
  const [result, setResult] = useState<z.infer<typeof schema> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    void supabase.rpc("my_visit_brokerage").then(({ data, error }) => {
      if (!current) return;
      const parsed = schema.safeParse(data);
      if (!error && parsed.success) setResult(parsed.data);
      else setError(true);
    });
    return () => {
      current = false;
    };
  }, []);
  if (error) return <p role="alert">Could not load your brokerage records.</p>;
  if (!result) return <p role="status">Loading your brokerage records…</p>;
  if (!result.length) return <p>No brokerage settlements have been recorded for your account.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {result.map((row) => (
        <article key={row.reference} className="space-y-2 rounded-lg border bg-card p-4">
          <h2 className="font-semibold text-primary">
            {row.reference} · {row.property_reference}
          </h2>
          <p className="text-sm capitalize">
            {row.kind} ·{" "}
            {new Date(row.closed_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-1">
            <dt>Agreed brokerage</dt>
            <dd>{money.format(row.fee / 100)}</dd>
            <dt>Verified visit payment adjustment</dt>
            <dd>{money.format(row.visit_adjustment / 100)}</dd>
            <dt>Brokerage received by Nimra</dt>
            <dd>{money.format(row.paid / 100)}</dd>
            <dt className="font-semibold">Outstanding</dt>
            <dd className="font-semibold">
              {money.format((row.fee - row.visit_adjustment - row.paid) / 100)}
            </dd>
          </dl>
        </article>
      ))}
    </div>
  );
}
