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
  payment: string | null;
};
export const Route = createFileRoute("/admin/photoshoots")({ component: Photoshoots });
function Photoshoots() {
  const [rows, set] = useState<Appointment[]>([]),
    [view, show] = useState("list");
  useEffect(() => {
    void supabase
      .rpc("calendar_items")
      .then(({ data }) =>
        set(
          ((data as Appointment[]) ?? []).filter(
            (r) => r.kind === "shoot" || r.kind === "assistance",
          ),
        ),
      );
  }, []);
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Photoshoots</h1>
      <p className="mt-2 text-muted-foreground">Requests, scheduling and offline payments.</p>
      <div className="mt-5 flex gap-3">
        <button className="rounded-md border px-4 py-2" onClick={() => show("list")}>
          List
        </button>
        <button className="rounded-md border px-4 py-2" onClick={() => show("calendar")}>
          Calendar
        </button>
      </div>
      {view === "calendar" ? (
        <Appointments role="admin" kind="shoot" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-secondary">
              <tr>
                {["Request", "Timing (IST)", "Status", "Payment", "Next action"].map((h) => (
                  <th className="p-3" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary underline"
                      to="/admin/photoshoots/$shootId"
                      params={{ shootId: r.id }}
                    >
                      {r.title || "Listing assistance"}
                    </Link>
                  </td>
                  <td className="p-3">
                    {r.start
                      ? new Date(r.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                      : "Awaiting proposal"}
                  </td>
                  <td className="p-3">{r.status.replaceAll("_", " ")}</td>
                  <td className="p-3">{r.payment || "Pending"}</td>
                  <td className="p-3">
                    <Link
                      className="text-primary underline"
                      to="/admin/photoshoots/$shootId"
                      params={{ shootId: r.id }}
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="p-6">No requests yet.</p>}
        </div>
      )}
    </AdminShell>
  );
}
