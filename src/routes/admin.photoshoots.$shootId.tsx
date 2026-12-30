import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { OwnerServices } from "@/components/OwnerServices";
import { AppointmentFollowups } from "@/components/admin/AppointmentFollowups";
import { Appointments } from "@/components/Appointments";
export const Route = createFileRoute("/admin/photoshoots/$shootId")({ component: Photoshoot });
function Photoshoot() {
  const { shootId } = Route.useParams();
  return (
    <AdminShell>
      <Link
        to="/admin/photoshoots"
        search={(previous) => previous}
        className="text-primary underline"
      >
        All photoshoots
      </Link>
      <h1 className="mt-4 text-3xl font-semibold text-primary">Photoshoot details</h1>
      <OwnerServices admin appointment={shootId} />
      <Appointments role="admin" kind="shoot" focusId={shootId} />
      <AppointmentFollowups appointment={shootId} />
    </AdminShell>
  );
}
