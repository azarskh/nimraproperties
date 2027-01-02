import { useRecordPreference } from "@/lib/admin-record-filters";
import { EnquiryCard } from "@/components/admin/QueueCards";
import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { createFileRoute, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAdminRefreshTick } from "@/lib/use-admin-refresh";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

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
    [kind, tab] = useState<"contact" | "history">("contact"),
    [status, setStatus] = useRecordPreference("enquiries:status", "all"),
    [properties, setProperties] = useState<Record<string, string>>({}),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  const refreshTick = useAdminRefreshTick();
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.from("enquiries").select("*").order("created_at", { ascending: false }),
      supabase.from("properties").select("ref_code,title,locality"),
    ]).then(
      ([leads, listings]) => {
        if (!active) return;
        setLoading(false);
        setFailed(!!leads.error || !!listings.error);
        if (!leads.error) set(leads.data ?? []);
        if (!listings.error)
          setProperties(
            Object.fromEntries(
              (listings.data ?? []).map((item) => [
                item.ref_code,
                [item.title, item.locality].filter(Boolean).join(" · "),
              ]),
            ),
          );
      },
      () => {
        if (active) {
          setLoading(false);
          setFailed(true);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [refreshTick]);
  const visible = rows
    .filter(
      (r) =>
        (kind === "contact" ? !r.property_id && !r.property_ref && r.kind === "enquiry" : !!r.property_id || !!r.property_ref || r.kind === "interest") &&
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
      <h1 className="text-3xl font-semibold text-primary">Contact messages</h1>
      <p className="mt-2 text-muted-foreground">General messages from Contact. Past property enquiries are retained separately for reference.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        {(["contact", "history"] as const).map((k) => (
          <button
            key={k}
            onClick={() => tab(k)}
            aria-pressed={kind === k}
            className={`rounded-md px-4 py-2 capitalize ${kind === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
          >
            {k === "contact" ? "General messages" : "Past property enquiries"}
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
            tab("contact");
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
      <div className="grid gap-3 lg:grid-cols-2">
        {page.items.map((r) => (
          <EnquiryCard key={r.id} item={r} property={properties[r.property_ref ?? ""]} />
        ))}
        {!visible.length && !loading && <p className="p-6">No matching leads.</p>}
      </div>
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
