import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const schema = z.object({
  collected: z.number(),
  monthly: z.number(),
  pending_verification: z.number(),
  pending_refunds: z.number(),
  outstanding_brokerage: z.number(),
  completed_transactions: z.number(),
  categories: z.array(z.object({ category: z.string(), collected: z.number() })),
  rows: z.array(
    z.object({
      id: z.string(),
      reference: z.string(),
      appointment_id: z.string().nullable(),
      category: z.string(),
      status: z.string(),
      expected: z.number(),
      recognised: z.number(),
      recorded_at: z.string().nullable(),
      method: z.string().nullable(),
      receipt_reference: z.string().nullable(),
    }),
  ),
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const title = (value: string) =>
  value.replaceAll("_", " ").replace(/^./, (char) => char.toUpperCase());
const cell = (value: string | number | null) => {
  let text = value == null ? "" : String(value);
  if (typeof value === "string" && /^\s*[=+@'-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
};

export function FinancialOperations() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<z.infer<typeof schema> | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [descending, setDescending] = useState(true);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setData(null);
    setError(false);
    void supabase.rpc("admin_financial_operations").then(({ data, error }) => {
      if (!active) return;
      const parsed = schema.safeParse(data);
      setError(Boolean(error) || !parsed.success);
      if (parsed.success) setData(parsed.data);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const filtered = (data?.rows ?? []).filter(
    (row) =>
      (!category || row.category === category) &&
      (!status || row.status === status) &&
      [row.reference, row.receipt_reference, row.method].some((field) =>
        (field ?? "").toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  if (!descending) filtered.reverse();

  function download() {
    const rows = filtered.map((row) => [
      row.id,
      row.reference,
      row.category,
      row.status,
      row.expected,
      row.recognised,
      row.method,
      row.receipt_reference,
      row.recorded_at,
    ]);
    const csv = [
      [
        "Record ID",
        "Reference",
        "Category",
        "Status",
        "Expected paise",
        "Net received paise",
        "Method",
        "Receipt reference",
        "Recorded at",
      ],
      ...rows,
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "nimra-financial-operations.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Financial operations
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Financial operations</DialogTitle>
          <DialogDescription>
            Review collections, refunds and brokerage. The record list shows the latest 300 entries.
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert">Could not load financial records.</p>}
        {!error && !data && <p role="status">Loading financial records…</p>}
        {data && (
          <div className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-3">
              {[
                ["Net collections", money.format(data.collected / 100)],
                ["This month (IST)", money.format(data.monthly / 100)],
                ["Outstanding brokerage", money.format(data.outstanding_brokerage / 100)],
                ["Pending verification", data.pending_verification],
                ["Pending refunds", data.pending_refunds],
                ["Closed transactions", data.completed_transactions],
              ].map(([label, value]) => (
                <div key={label} className="rounded border p-2">
                  <dt>{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <details>
              <summary className="cursor-pointer font-medium">Net collections by category</summary>
              <ul className="mt-2 space-y-1">
                {data.categories.map((row) => (
                  <li key={row.category}>
                    {title(row.category)} · {money.format(row.collected / 100)}
                  </li>
                ))}
              </ul>
            </details>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                aria-label="Search payments"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search reference or method"
              />
              <select
                aria-label="Payment category"
                className="h-10 rounded border bg-background px-2 pr-8"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">All categories</option>
                {data.categories.map((row) => (
                  <option key={row.category} value={row.category}>
                    {title(row.category)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Payment status"
                className="h-10 rounded border bg-background px-2 pr-8"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                {Array.from(new Set(data.rows.map((row) => row.status))).map((value) => (
                  <option key={value} value={value}>
                    {title(value)}
                  </option>
                ))}
              </select>
              <Button variant="outline" onClick={() => setDescending((value) => !value)}>
                {descending ? "Newest first" : "Oldest first"}
              </Button>
            </div>
            {filtered.length > 0 && (
              <Button variant="outline" onClick={download}>
                Download filtered records (CSV)
              </Button>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead>
                  <tr>
                    {["Reference", "Status", "Expected", "Net received", "Recorded (IST)"].map(
                      (heading) => (
                        <th key={heading} className="p-2">
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.category + row.id} className="border-t">
                      <td className="p-2">
                        {row.appointment_id ? (
                          row.category === "photo_shoot" ? (
                            <Link
                              to="/admin/photoshoots/$shootId"
                              params={{ shootId: row.appointment_id }}
                              className="underline"
                            >
                              {row.reference}
                            </Link>
                          ) : (
                            <Link
                              to="/admin/visits/$visitId"
                              params={{ visitId: row.appointment_id }}
                              className="underline"
                            >
                              {row.reference}
                            </Link>
                          )
                        ) : (
                          row.reference
                        )}
                        <p className="text-muted-foreground">{title(row.category)}</p>
                      </td>
                      <td className="p-2">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="p-2">{money.format(row.expected / 100)}</td>
                      <td className="p-2">{money.format(row.recognised / 100)}</td>
                      <td className="p-2">
                        {row.recorded_at
                          ? new Date(row.recorded_at).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                            })
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && <p>No financial records match these filters.</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
