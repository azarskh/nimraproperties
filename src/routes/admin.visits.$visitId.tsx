import { createFileRoute, Link } from "@tanstack/react-router";
import { ConciergeVisitStops } from "@/components/admin/ConciergeVisitStops";
import { AdminShell } from "@/components/admin/AdminShell";
import { BrokerageSettlement } from "@/components/admin/BrokerageSettlement";
import { AppointmentFollowups } from "@/components/admin/AppointmentFollowups";
import { Appointments } from "@/components/Appointments";
export const Route = createFileRoute("/admin/visits/$visitId")({ component: Visit });
function Visit() {
  const { visitId } = Route.useParams();
  return (
    <AdminShell>
      <Link to="/admin/visits" search={true} className="text-primary underline">
        All site visits
      </Link>
      <h1 className="mt-4 text-3xl font-semibold text-primary">Site visit details</h1>
      <Appointments role="admin" kind="visit" focusId={visitId} />
      <ConciergeVisitStops appointment={visitId} />
      <BrokerageSettlement appointment={visitId} />
      <AppointmentFollowups appointment={visitId} />
    </AdminShell>
  );
}
