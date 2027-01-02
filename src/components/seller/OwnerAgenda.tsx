import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { StatusBadge } from "@/components/ui/status-badge";
import { supabase } from "@/integrations/supabase/client";

const agendaRows = z.array(
  z.object({
    id: z.string().uuid(),
    kind: z.enum(["visit", "shoot", "assistance"]),
    status: z.string(),
    starts_at: z.string().nullable(),
    property_id: z.string().uuid().nullable(),
    title: z.string(),
  }),
);
const when = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export function OwnerAgenda({ property }: { property?: string }) {
  const [rows, setRows] = useState<z.infer<typeof agendaRows> | null>();
  useEffect(() => {
    let active = true;
    void supabase.rpc("owner_workspace_agenda", property ? { property } : {}).then(
      ({ data, error }) => {
        if (!active) return;
        const parsed = agendaRows.safeParse(data);
        setRows(!error && parsed.success ? parsed.data : null);
      },
      () => {
        if (active) setRows(null);
      },
    );
    return () => {
      active = false;
    };
  }, [property]);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold text-primary">Upcoming visits and services</h2>
      {rows === undefined ? (
        <p role="status">Loading your agenda…</p>
      ) : rows === null ? (
        <p role="alert">Could not load your agenda. Refresh to try again.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No upcoming appointments.</p>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => {
            const timestamp = row.starts_at ? Date.parse(row.starts_at) : NaN;
            return (
              <li
                key={row.id + (row.property_id ?? "")}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div>
                  <p className="font-medium">{row.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {row.kind === "visit"
                      ? "Guided visit"
                      : row.kind === "shoot"
                        ? "Photoshoot"
                        : "Service"}
                    {Number.isFinite(timestamp) && " · " + when.format(timestamp) + " IST"}
                  </p>
                </div>
                <StatusBadge status={row.status} />
                <Link
                  className="text-sm font-semibold text-primary underline"
                  to={
                    row.kind === "visit"
                      ? "/seller/visits"
                      : row.kind === "shoot"
                        ? "/seller/photoshoots"
                        : "/seller/assistance"
                  }
                  search={{ appointment: row.id }}
                >
                  Open appointment
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
