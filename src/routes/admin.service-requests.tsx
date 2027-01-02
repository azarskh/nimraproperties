import { createFileRoute, Outlet, useChildMatches, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { ConciergeServiceQueue } from "@/components/admin/ConciergeServiceQueue";
import { OwnerServices } from "@/components/OwnerServices";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";

export const Route = createFileRoute("/admin/service-requests")({
  component: ServiceRequestsRoute,
  validateSearch: (input): { create?: boolean } =>
    input["create"] === true ? { create: true } : {},
});
function ServiceRequestsRoute() {
  const children = useChildMatches();
  return children.length ? (
    <Outlet />
  ) : (
    <AdminShell>
      <ServiceRequests />
    </AdminShell>
  );
}
function ServiceRequests() {
  const { create = false } = Route.useSearch();
  const [rows, setRows] =
    useState<
      { id: string; title: string | null; status: string; service_status: string | null }[]
    >();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("admin_appointment_register"),
      supabase.rpc("owner_service_records"),
    ]).then(
      ([appointments, services]) => {
        if (!active) return;
        if (appointments.error || services.error) {
          setFailed(true);
          return;
        }
        const grouped = new Set(
          ((services.data ?? []) as { id: string; concierge_request_id: string | null }[])
            .filter((row) => row.concierge_request_id)
            .map((row) => row.id),
        );
        setRows(
          (
            (appointments.data as {
              id: string;
              title: string | null;
              kind: string;
              status: string;
              service_status: string | null;
            }[]) ?? []
          ).filter((row) => row.kind === "assistance" && !grouped.has(row.id)),
        );
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold text-primary">Service Requests</h1>
        <p className="mt-2 text-muted-foreground">
          Acknowledge requests, prepare itemized quotes and coordinate services.
        </p>
      </header>
      <ConciergeServiceQueue initiallyOpen alwaysOpen startCreating={create} />
      <section className="rounded-xl border bg-card p-4 space-y-3">
        <h2 className="font-semibold text-primary">
          Earlier service and listing assistance requests
        </h2>
        {failed ? (
          <p role="alert">Could not load earlier requests.</p>
        ) : !rows ? (
          <p role="status">Loading earlier requests.</p>
        ) : rows.length ? (
          <ul className="grid gap-3 lg:grid-cols-2">
            {rows.map((row) => (
              <li key={row.id} className="space-y-3 rounded-xl border bg-card p-4">
                <h3 className="font-semibold text-primary">{row.title || "Listing assistance"}</h3>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge status={row.service_status ?? row.status} />
                  <Button asChild size="sm" variant="outline">
                    <Link
                      to="/admin/service-appointments/$appointmentId"
                      params={{ appointmentId: row.id }}
                    >
                      Open request
                    </Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No earlier requests.</p>
        )}
      </section>
      <details className="rounded-xl border bg-card p-4">
        <summary className="cursor-pointer font-semibold">
          Service catalogue and Owner agreement settings
        </summary>
        <OwnerServices admin />
      </details>
    </div>
  );
}
