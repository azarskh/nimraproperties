import { VisitAcknowledgement } from "@/components/admin/VisitAcknowledgement";
import { AdminTermsAudit } from "@/components/admin/AdminTermsAudit";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ConciergeVisitStops } from "@/components/admin/ConciergeVisitStops";
import { AdminShell } from "@/components/admin/AdminShell";
import { BrokerageSettlement } from "@/components/admin/BrokerageSettlement";
import { AppointmentFollowups } from "@/components/admin/AppointmentFollowups";
import { Appointments } from "@/components/Appointments";
import { VisitOperationsCard, useVisitOperations } from "@/components/admin/VisitOperations";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/admin/visits/$visitId")({ component: Visit });
function Visit() {
  const { visitId } = Route.useParams();
  const { rows, error, refresh } = useVisitOperations(visitId);
  const row = rows?.[0];
  return (
    <AdminShell>
      <Button asChild variant="ghost" className="px-2">
        <Link to="/admin/visits" search={true}>
          <ArrowLeft className="size-4" /> All site visits
        </Link>
      </Button>
      <div className="mt-4 mb-5">
        <h1 className="text-3xl font-semibold text-primary">
          {row ? row.property_title : "Site visit details"}
        </h1>
        {row && <p className="mt-1 text-muted-foreground">{row.reference} · Free guided visit</p>}
      </div>
      {error ? (
        <div role="alert" className="rounded-lg border p-4">
          Could not load the visit.{" "}
          <Button size="sm" variant="outline" onClick={refresh}>
            Try again
          </Button>
        </div>
      ) : !rows ? (
        <p role="status">Loading visit…</p>
      ) : row ? (
        <>
          <VisitOperationsCard row={row} detail refresh={refresh} />
          <VisitAcknowledgement key={row.id + row.status} row={row} />
          {row.status === "completed" && row.requirement_id && (
            <section className="mt-5 rounded-xl border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-primary">Next steps after this visit</h2>
                <p className="text-sm text-muted-foreground">
                  If the Seeker chooses to proceed, record the deal separately.
                </p>
              </div>
              <Button variant="outline" asChild>
                <Link
                  to="/admin/requirements/$requirementId"
                  params={{ requirementId: row.requirement_id }}
                  hash="deal"
                >
                  Open deal & payments
                </Link>
              </Button>
            </section>
          )}
          {!row.requirement_id && (
            <details className="mt-5 rounded-xl border bg-card p-4">
              <summary className="cursor-pointer font-medium text-primary">
                Earlier brokerage records
              </summary>
              <BrokerageSettlement appointment={visitId} />
            </details>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            This visit was created under the previous scheduling workflow.
          </p>
          <Appointments role="admin" kind="visit" focusId={visitId} />
          <ConciergeVisitStops appointment={visitId} />
          <details className="mt-5 rounded-xl border bg-card p-4">
            <summary className="cursor-pointer font-medium text-primary">
              Deal and brokerage
            </summary>
            <BrokerageSettlement appointment={visitId} />
          </details>
          <AppointmentFollowups appointment={visitId} />
        </>
      )}
      <AdminTermsAudit recordKind="visit" recordId={visitId} />
    </AdminShell>
  );
}
