import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { Appointments } from "@/components/Appointments";
export const Route = createFileRoute("/admin/photoshoots/$shootId")({ component: Photoshoot });
function Photoshoot() {
  const { shootId } = Route.useParams();
  return (
    <AdminShell>
      <Link to="/admin/photoshoots" className="text-primary underline">
        All photoshoots
      </Link>
      <h1 className="mt-4 text-3xl font-semibold text-primary">Photoshoot details</h1>
      <Appointments role="admin" kind="shoot" focusId={shootId} />
    </AdminShell>
  );
}
