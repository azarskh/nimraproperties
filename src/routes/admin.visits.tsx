import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { Appointments } from "@/components/Appointments";
type Appointment = {
  id: string;
  kind: string;
  status: string;
  title: string;
  start: string | null;
  buyerConfirmed: string | null;
  sellerConfirmed: string | null;
};
export const Route = createFileRoute("/admin/visits")({ component: Visits });
function Visits() {
  const [rows, set] = useState<Appointment[]>([]),
    [view, show] = useState("list"),
    [status, filter] = useState("all");
  useEffect(() => {
    void supabase
      .rpc("calendar_items")
      .then(({ data }) => set(((data as Appointment[]) ?? []).filter((r) => r.kind === "visit")));
  }, []);
  const visible = rows.filter((r) => status === "all" || r.status === status);
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Site Visits</h1>
      <p className="mt-2 text-muted-foreground">
        Review requests, confirmations and scheduled visits.
      </p>
      <div className="mt-5 flex gap-3">
        <button className="rounded-md border px-4 py-2" onClick={() => show("list")}>
          List
        </button>
        <button className="rounded-md border px-4 py-2" onClick={() => show("calendar")}>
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
      {view === "calendar" ? (
        <Appointments role="admin" kind="visit" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-secondary">
              <tr>
                {["Property", "Timing (IST)", "Buyer", "Seller", "Status", "Next action"].map(
                  (h) => (
                    <th className="p-3" key={h}>
                      {h}
                    </th>
                  ),
                )}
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
                      {r.title || "Visit"}
                    </Link>
                  </td>
                  <td className="p-3">
                    {r.start
                      ? new Date(r.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                      : "Awaiting proposal"}
                  </td>
                  <td className="p-3">{r.buyerConfirmed || "Pending"}</td>
                  <td className="p-3">{r.sellerConfirmed || "Pending"}</td>
                  <td className="p-3">{r.status.replaceAll("_", " ")}</td>
                  <td className="p-3">
                    <Link
                      className="text-primary underline"
                      to="/admin/visits/$visitId"
                      params={{ visitId: r.id }}
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && <p className="p-6">No visits match this filter.</p>}
        </div>
      )}
    </AdminShell>
  );
}
