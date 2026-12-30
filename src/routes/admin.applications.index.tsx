import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { ListingUpdates } from "@/components/admin/ListingUpdates";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/status-badge";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/admin/applications/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/properties", search: { tab: "applications" } });
  },
  head: () => ({ meta: [{ title: "Seller applications | Nimra Properties" }] }),
  component: Applications,
});

type Application = Tables<"seller_applications">;

export function Applications() {
  const dates = useAdminRecordFilters("applications");
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("active");
  const [query, setQuery] = useState("");

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase
        .from("seller_applications")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) toast.error("Could not load seller applications.");
      setApplications(data ?? []);
      setLoading(false);
    })();
  }, []);

  const filtered = applications
    .filter(
      (item) =>
        dates.matches(item.created_at) &&
        (status === "all" ||
          (status === "active" &&
            !item.property_id &&
            item.status !== "rejected" &&
            item.status !== "converted") ||
          item.status === status) &&
        `${item.ref_code} ${item.title} ${item.owner_name} ${item.locality}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((left, right) => dates.compare(left.created_at, right.created_at));
  const pending = applications.filter((item) =>
    ["pending_review", "under_verification", "changes_requested"].includes(item.status),
  ).length;

  const page = useRecordPage(filtered);
  return (
    <AdminShell>
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">Review queue</p>
          <h1 className="mt-1 text-3xl font-semibold text-primary">Applications</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {applications.length} received · {pending} awaiting review
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Status</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="h-10 min-w-40 rounded-md border bg-background px-3 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="active">Active queue</option>
            <option value="all">All applications and history</option>
            <option value="pending_review">Pending review</option>
            <option value="under_verification">Under verification</option>
            <option value="changes_requested">Changes requested</option>
            <option value="ready_to_publish">Approved</option>
            <option value="converted">Draft created</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
      </header>
      <input
        aria-label="Search applications"
        placeholder="Search reference, Owner, property or locality"
        className="mt-4 h-10 rounded-md border bg-background px-3"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="my-3">
        <AdminRecordFilters
          filters={dates}
          label="Submitted"
          onReset={() => {
            setStatus("active");
            setQuery("");
          }}
        />
      </div>
      <nav aria-label="Property sections" className="mt-6 flex gap-4 border-b text-sm font-medium">
        <span className="border-b-2 border-primary pb-3 text-primary">Applications</span>
        <Link
          to="/admin/properties"
          search={{}}
          className="pb-3 text-muted-foreground hover:text-primary"
        >
          Property Listings
        </Link>
        <Link to="/admin/properties/new" className="ml-auto pb-3 text-primary">
          Add Property
        </Link>
      </nav>
      <ListingUpdates />

      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading applications…</p>
      ) : filtered.length === 0 ? (
        <div className="mt-7 rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          {applications.length
            ? "No applications match this status."
            : "No applications yet. New seller submissions will appear here."}
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-secondary/60 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Property</th>
                  <th className="px-4 py-3 font-medium">Seller</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Received</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {page.items.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-secondary/30">
                    <td className="whitespace-nowrap px-4 py-4">
                      <Link
                        to="/admin/applications/$applicationId"
                        params={{ applicationId: item.id }}
                        className="font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {item.ref_code || item.id.slice(0, 8).toUpperCase()}
                      </Link>
                    </td>
                    <td className="px-4 py-4 font-medium text-foreground">{item.title}</td>
                    <td className="px-4 py-4">{item.owner_name}</td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {[item.locality, item.city].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                      {new Date(item.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
