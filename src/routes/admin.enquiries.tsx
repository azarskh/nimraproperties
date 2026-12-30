import { useRecordPreference } from "@/lib/admin-record-filters";
import { RecordTable } from "@/components/ui/record-table";
import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { StatusBadge } from "@/components/ui/status-badge";
import { Input } from "@/components/ui/input";
export const Route = createFileRoute("/admin/enquiries")({ component: EnquiriesRoute });
function EnquiriesRoute() {
  const children = useChildMatches();
  return children.length ? <Outlet /> : <Enquiries />;
}

function Enquiries() {
  const dates = useAdminRecordFilters("enquiries");
  const [rows, set] = useState<Tables<"enquiries">[]>([]),
    [search, filter] = useRecordPreference("enquiries:search", ""),
    [kind, tab] = useRecordPreference("enquiries:kind", "all"),
    [status, setStatus] = useRecordPreference("enquiries:status", "all"),
    [properties, setProperties] = useState<Record<string, string>>({}),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    void Promise.all([
      supabase.from("enquiries").select("*").order("created_at", { ascending: false }),
      supabase.from("properties").select("ref_code,title,locality"),
    ]).then(([leads, listings]) => {
      setLoading(false);
      setFailed(!!leads.error || !!listings.error);
      set(leads.data ?? []);
      setProperties(
        Object.fromEntries(
          (listings.data ?? []).map((item) => [
            item.ref_code,
            [item.title, item.locality].filter(Boolean).join(" · "),
          ]),
        ),
      );
    });
  }, []);
  const visible = rows
    .filter(
      (r) =>
        (kind === "all" || r.kind === kind) &&
        (status === "all" || r.status === status) &&
        dates.matches(r.created_at) &&
        `${r.name} ${r.ref_code} ${r.property_ref} ${properties[r.property_ref ?? ""] ?? ""} ${r.email}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((left, right) => dates.compare(left.created_at, right.created_at));
  const page = useRecordPage(visible, 30, "enquiries");
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Enquiries & Interests</h1>
      <p className="mt-2 text-muted-foreground">Follow up with registered Seekers and guests.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        {["all", "enquiry", "interest"].map((k) => (
          <button
            key={k}
            onClick={() => tab(k)}
            aria-pressed={kind === k}
            className={`rounded-md px-4 py-2 capitalize ${kind === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
          >
            {k}
          </button>
        ))}
        <Input
          aria-label="Search leads"
          placeholder="Search reference, property or contact"
          className="w-full min-w-64 flex-1"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
      </div>
      <div className="my-3">
        <AdminRecordFilters
          fields={
            <>
              <label className="grid gap-1 text-sm">
                Follow-up status
                <select
                  aria-label="Follow-up status"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  defaultValue={status}
                  name="status"
                >
                  <option value="all">All statuses</option>
                  {["new", "contacted", "qualified", "closed", "spam"].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            </>
          }
          onApply={(form) => {
            setStatus(String(form.get("status") ?? "all"));
          }}
          active={[
            status !== "all"
              ? { label: "Follow-up status · " + status, clear: () => setStatus("all") }
              : null,
          ].filter((item) => item !== null)}

          filters={dates}
          label="Received"
          onReset={() => {
            filter("");
            setStatus("all");
            tab("all");
          }}
        />
      </div>
      {failed && (
        <p role="alert" className="mt-4 text-destructive">
          Could not load all records. Refresh to try again.
        </p>
      )}
      {loading && <p className="mt-4 text-sm text-muted-foreground">Loading enquiries…</p>}
      <p className="my-3 text-sm text-muted-foreground">{visible.length} records</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <RecordTable labels={["Reference", "Seeker", "Property", "Type", "Received", "Status"]}>
          <thead role="rowgroup" className="bg-secondary">
            <tr role="row">
              {["Reference", "Buyer", "Property", "Type", "Received", "Status"].map((h) => (
                <th role="columnheader" key={h} className="p-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((r) => (
              <tr role="row" key={r.id} className="border-t">
                <td role="cell" className="p-3">
                  <div className="min-w-0">
                    <Link
                      className="font-medium text-primary underline"
                      to="/admin/enquiries/$leadId"
                      params={{ leadId: r.id }}
                    >
                      {r.ref_code}
                    </Link>
                  </div>
                </td>
                <td role="cell" className="p-3">
                  <div className="min-w-0">
                    {r.name}
                    <small className="block">{r.buyer_id ? "Registered" : "Guest"}</small>
                  </div>
                </td>
                <td role="cell" className="p-3">
                  <div className="min-w-0">
                    {r.property_ref || "General"}
                    {properties[r.property_ref ?? ""] && (
                      <small className="block text-muted-foreground">
                        {properties[r.property_ref ?? ""]}
                      </small>
                    )}
                  </div>
                </td>
                <td role="cell" className="p-3 capitalize">
                  <div className="min-w-0">{r.kind}</div>
                </td>
                <td role="cell" className="p-3">
                  <div className="min-w-0">
                    {new Date(r.created_at).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </div>
                </td>
                <td role="cell" className="p-3">
                  <div className="min-w-0">
                    <StatusBadge status={r.status} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </RecordTable>
        {!visible.length && !loading && <p className="p-6">No matching leads.</p>}
      </div>
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
