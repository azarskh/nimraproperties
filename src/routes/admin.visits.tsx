import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { VisitCheckoutSettings } from "@/components/admin/VisitCheckoutSettings";
import { AppointmentCalendar } from "@/components/admin/AppointmentCalendar";
import { StatusBadge } from "@/components/ui/status-badge";
type Appointment = {
  id: string;
  kind: string;
  status: string;
  title: string;
  start: string | null;
  buyerConfirmed: string | null;
  sellerConfirmed: string | null;
};
export const Route = createFileRoute("/admin/visits")({ component: VisitsRoute });
function VisitsRoute() {
  const children = useChildMatches();
  return children.length ? <Outlet /> : <Visits />;
}

function Visits() {
  const [rows, set] = useState<Appointment[]>([]),
    [view, show] = useState("list"),
    [status, filter] = useState("all"),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    void supabase.rpc("calendar_items").then(({ data, error }) => {
      setLoading(false);
      setFailed(!!error);
      if (!error) set(((data as Appointment[]) ?? []).filter((r) => r.kind === "visit"));
    });
  }, []);
  const visible = rows.filter((r) => status === "all" || r.status === status);
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Site Visits</h1>
      <p className="mt-2 text-muted-foreground">
        Review requests, confirmations and scheduled visits.
      </p>
      <Link
        to="/admin/availability"
        className="mt-3 inline-block text-sm font-medium text-primary underline"
      >
        Manage admin availability
      </Link>
      <div className="mt-5 flex flex-wrap gap-3">
        <VisitCheckoutSettings />
        <button
          className={`rounded-md border px-4 py-2 ${view === "list" ? "bg-primary text-primary-foreground" : ""}`}
          aria-pressed={view === "list"}
          onClick={() => show("list")}
        >
          List
        </button>
        <button
          className={`rounded-md border px-4 py-2 ${view === "calendar" ? "bg-primary text-primary-foreground" : ""}`}
          aria-pressed={view === "calendar"}
          onClick={() => show("calendar")}
        >
          Calendar
        </button>
        <select
          aria-label="Visit status"
          className="h-10 rounded-md border bg-background px-3 pr-10"
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">All statuses</option>
          {[
            "requested",
            "proposed",
            "awaiting_confirmation",
            "scheduled",
            "reschedule_requested",
            "completed",
            "cancelled",
            "no_show",
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {failed && (
        <p role="alert" className="mt-4 text-destructive">
          Could not load site visits. Refresh to try again.
        </p>
      )}
      {loading && <p className="mt-4 text-sm text-muted-foreground">Loading site visits…</p>}
      <p className="mt-3 text-sm text-muted-foreground">{visible.length} site visits</p>
      {view === "calendar" ? (
        <AppointmentCalendar kind="visit" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-secondary">
              <tr>
                {[
                  "Property / request",
                  "Timing (IST)",
                  "Buyer confirmation",
                  "Seller confirmation",
                  "Status",
                ].map((h) => (
                  <th className="p-3" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary underline"
                      to="/admin/visits/$visitId"
                      params={{ visitId: r.id }}
                    >
                      {r.title || "Site visit request"}
                    </Link>
                  </td>
                  <td className="p-3">
                    {r.start
                      ? new Date(r.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                      : "Awaiting proposal"}
                  </td>
                  <td className="p-3">{r.buyerConfirmed || "Pending"}</td>
                  <td className="p-3">{r.sellerConfirmed || "Pending"}</td>
                  <td className="p-3">
                    <StatusBadge status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && !loading && <p className="p-6">No visits match this filter.</p>}
        </div>
      )}
    </AdminShell>
  );
}
