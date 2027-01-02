import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { AppointmentFollowups } from "@/components/admin/AppointmentFollowups";
import { Appointments } from "@/components/Appointments";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
export const Route = createFileRoute("/admin/photoshoots/$shootId")({ component: Photoshoot });
function Photoshoot() {
  const { shootId } = Route.useParams();
  return (
    <AdminShell>
      <PhotoshootWorkspace shootId={shootId} />
    </AdminShell>
  );
}
function PhotoshootWorkspace({ shootId }: { shootId: string }) {
  const navigate = useNavigate();
  const [ready, setReady] = useState<boolean>();
  useEffect(() => {
    let active = true;
    void supabase.rpc("admin_appointment_register").then(
      ({ data, error }) => {
        if (!active) return;
        const item = ((Array.isArray(data) ? data : []) as { id: string; kind: string }[]).find(
          (row) => row.id === shootId,
        );
        if (!error && item?.kind === "assistance") {
          void navigate({
            to: "/admin/service-appointments/$appointmentId",
            params: { appointmentId: shootId },
            replace: true,
          });
          return;
        }
        setReady(!error && item?.kind === "shoot");
      },
      () => {
        if (active) setReady(false);
      },
    );
    return () => {
      active = false;
    };
  }, [shootId, navigate]);
  return (
    <>
      <Link
        to="/admin/photoshoots"
        search={(previous) => previous}
        className="text-primary underline"
      >
        All photoshoots
      </Link>
      {ready === undefined ? (
        <p role="status" className="mt-4">
          Opening appointment.
        </p>
      ) : !ready ? (
        <p className="mt-4" role="alert">
          This photoshoot could not be opened.
        </p>
      ) : (
        <>
          <h1 className="mt-4 text-3xl font-semibold text-primary">Photoshoot details</h1>
          <Tabs defaultValue="appointment" className="mt-4">
            <TabsList className="flex h-auto flex-wrap justify-start">
              <TabsTrigger value="appointment">Appointment</TabsTrigger>
              <TabsTrigger value="followup">Follow-up</TabsTrigger>
            </TabsList>
            <TabsContent value="appointment">
              <Appointments role="admin" kind="shoot" focusId={shootId} />
            </TabsContent>
            <TabsContent value="followup">
              <AppointmentFollowups appointment={shootId} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </>
  );
}
