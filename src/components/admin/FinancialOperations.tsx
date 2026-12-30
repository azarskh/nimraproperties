import { RecordPagination } from "@/components/admin/RecordPagination";
import { AdminRecordFilters } from "./RecordFilters";
import { useAdminRecordFilters } from "@/lib/admin-record-filters";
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
});
const financialPage = z.object({
  count: z.number(),
  methods: z.array(z.string()),
  categories: z.array(z.string()),
  statuses: z.array(z.string()),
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
      customer: z.string().nullable(),
      property_reference: z.string().nullable(),
      property_title: z.string().nullable(),
      refund_reason: z.string().nullable(),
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
  const dates = useAdminRecordFilters("finance");
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState("");
  const [minValue, setMinValue] = useState("");
  const [maxValue, setMaxValue] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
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

  const criteriaKey = JSON.stringify({
    ...dates.value,
    query,
    category,
    status,
    method,
    min: minValue ? Math.round(Number(minValue) * 100) : "",
    max: maxValue ? Math.round(Number(maxValue) * 100) : "",
  });
  const [selection, setSelection] = useState({ key: "", number: 1 });
  const [pageData, setPageData] = useState<z.infer<typeof financialPage> | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageError, setPageError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const number = selection.key === criteriaKey ? selection.number : 1;
  const size = 30;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingPage(true);
    setPageError(false);
    const timer = window.setTimeout(() => {
      void supabase
        .rpc("admin_financial_page", {
          criteria: JSON.parse(criteriaKey),
          start_at: (number - 1) * size,
          page_size: size,
        })
        .then(({ data, error }) => {
          if (!active) return;
          const parsed = financialPage.safeParse(data);
          if (parsed.success && !error) {
            const last = Math.max(1, Math.ceil(parsed.data.count / size));
            if (number > last) {
              setSelection({ key: criteriaKey, number: last });
              return;
            }
            setPageData(parsed.data);
          } else setPageError(true);
          setLoadingPage(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, criteriaKey, number]);

  async function download() {
    setDownloading(true);
    setPageError(false);
    try {
      const records: z.infer<typeof financialPage>["rows"] = [];
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await supabase.rpc("admin_financial_page", {
          criteria: JSON.parse(criteriaKey),
          start_at: offset,
          page_size: 100,
        });
        const parsed = financialPage.safeParse(data);
        if (error || !parsed.success) throw Error("Export unavailable");
        records.push(...parsed.data.rows);
        if (parsed.data.rows.length < 100 || records.length >= parsed.data.count) break;
      }
      const rows = records.map((row) => [
        row.id,
        row.reference,
        row.category,
        row.status,
        row.expected,
        row.recognised,
        row.method,
        row.receipt_reference,
        row.customer,
        row.property_reference,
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
          "Customer",
          "Property reference",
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
    } catch {
      setPageError(true);
    } finally {
      setDownloading(false);
    }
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
            Review collections, refunds and brokerage. Results include all matching records.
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
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Input
                aria-label="Search payments"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Reference, customer, property or refund reason"
              />
              <select
                aria-label="Payment category"
                className="h-10 rounded border bg-background px-2 pr-8"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">All categories</option>
                {(pageData?.categories ?? []).map((value) => (
                  <option key={value} value={value}>
                    {title(value)}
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
                {(pageData?.statuses ?? []).map((value) => (
                  <option key={value} value={value}>
                    {title(value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Payment method"
                value={method}
                onChange={(event) => setMethod(event.target.value)}
                className="h-10 rounded border bg-background px-3 pr-8"
              >
                <option value="">All payment methods</option>
                {(pageData?.methods ?? []).map((value) => (
                  <option key={value} value={value}>
                    {title(value)}
                  </option>
                ))}
              </select>
              <Input
                type="number"
                min="0"
                className="w-32"
                placeholder="Min (₹)"
                aria-label="Minimum expected amount"
                value={minValue}
                onChange={(event) => setMinValue(event.target.value)}
              />
              <Input
                type="number"
                min="0"
                className="w-32"
                placeholder="Max (₹)"
                aria-label="Maximum expected amount"
                value={maxValue}
                onChange={(event) => setMaxValue(event.target.value)}
              />
            </div>
            <AdminRecordFilters
              filters={dates}
              label="Recorded"
              onReset={() => {
                setQuery("");
                setCategory("");
                setStatus("");
                setMethod("");
                setMinValue("");
                setMaxValue("");
              }}
            />
            {pageError && <p role="alert">Could not load or export financial records.</p>}
            {loadingPage && <p role="status">Loading matching records…</p>}
            {!loadingPage && !pageError && (
              <p className="text-sm text-muted-foreground">
                {pageData?.count ?? 0} matching records
              </p>
            )}
            {!!pageData?.count && !loadingPage && !pageError && (
              <Button variant="outline" disabled={downloading} onClick={() => void download()}>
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
                  {(!loadingPage && !pageError ? (pageData?.rows ?? []) : []).map((row) => (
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
                        {row.customer && <p>{row.customer}</p>}
                        {row.refund_reason && <p>{title(row.refund_reason)}</p>}
                        {row.property_reference && <p>{row.property_reference}</p>}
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
            {!loadingPage && !pageError && (
              <RecordPagination
                page={number}
                pages={Math.max(1, Math.ceil((pageData?.count ?? 0) / size))}
                select={(next) => setSelection({ key: criteriaKey, number: next })}
              />
            )}
            {!loadingPage && !pageError && pageData?.count === 0 && (
              <p>No financial records match these filters.</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
