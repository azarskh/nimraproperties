import { useRecordPage, useAdminRecordFilters } from "@/lib/admin-record-filters";
import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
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
    cancelled_after_closure_at: z.string().nullable().optional(),
    refund_reviewed: z.boolean().optional(),
    refund_due: z.number().optional(),
    refund_paid: z.number().optional(),
  }),
);
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function SeekerBrokerage() {
  const [result, setResult] = useState<z.infer<typeof schema> | null>(null);
  const [error, setError] = useState(false);
  const filters = useAdminRecordFilters("seeker-brokerage");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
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
  const matching = (result ?? [])
    .filter(
      (row) =>
        filters.matches(row.closed_at) &&
        [row.reference, row.property_reference].some((value) =>
          value.toLowerCase().includes(search.trim().toLowerCase()),
        ) &&
        (status === "all" ||
          (status === "cancelled"
            ? !!row.cancelled_after_closure_at
            : !row.cancelled_after_closure_at &&
              row.fee > row.visit_adjustment + row.paid === (status === "outstanding"))),
    )
    .sort((left, right) => filters.compare(left.closed_at, right.closed_at));
  const page = useRecordPage(matching);
  if (error) return <p role="alert">Could not load your brokerage records.</p>;
  if (!result) return <p role="status">Loading your brokerage records…</p>;
  if (!result.length) return <p>No brokerage settlements have been recorded for your account.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input
          className="h-10 rounded border bg-background px-3"
          aria-label="Search settlements"
          placeholder="Settlement or property reference"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="h-10 rounded border bg-background px-3 pr-8"
          aria-label="Settlement status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="outstanding">Outstanding</option>
          <option value="settled">Settled</option>
          <option value="cancelled">Cancelled after closure</option>
        </select>
      </div>
      <AdminRecordFilters
        filters={filters}
        label="Closed"
        onReset={() => {
          setSearch("");
          setStatus("all");
        }}
      />
      {!matching.length && <p>No settlements match these filters.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {page.items.map((row) => (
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
              {row.cancelled_after_closure_at ? (
                <>
                  <dt className="font-semibold">Cancelled after closure</dt>
                  <dd>{row.refund_reviewed ? "Refund reviewed" : "Review pending"}</dd>
                  <dt>Approved refund</dt>
                  <dd>{money.format((row.refund_due ?? 0) / 100)}</dd>
                  <dt>Refund actually paid</dt>
                  <dd>{money.format((row.refund_paid ?? 0) / 100)}</dd>
                </>
              ) : (
                <>
                  <dt className="font-semibold">Outstanding</dt>
                  <dd className="font-semibold">
                    {money.format((row.fee - row.visit_adjustment - row.paid) / 100)}
                  </dd>
                </>
              )}
            </dl>
          </article>
        ))}
      </div>
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </div>
  );
}
