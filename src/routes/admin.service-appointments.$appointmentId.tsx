import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { OwnerServices } from "@/components/OwnerServices";
import { AppointmentFollowups } from "@/components/admin/AppointmentFollowups";
import { Appointments } from "@/components/Appointments";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
export const Route = createFileRoute("/admin/service-appointments/$appointmentId")({
  component: ServiceAppointment,
});
function ServiceAppointment() {
  const { appointmentId } = Route.useParams();
  return (
    <AdminShell>
      <Workspace appointment={appointmentId} />
    </AdminShell>
  );
}
function Workspace({ appointment }: { appointment: string }) {
  const navigate = useNavigate();
  const [ready, setReady] = useState<boolean>();
  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("owner_service_records", { appointment }),
      supabase.rpc("admin_appointment_register"),
    ]).then(
      ([line, item]) => {
        if (!active) return;
        const record = (Array.isArray(item.data) ? item.data : []) as {
          id: string;
          kind: string;
        }[];
        const selected = record.find((row) => row.id === appointment);
        const service = (
          (Array.isArray(line.data) ? line.data : []) as { concierge_request_id: string | null }[]
        )[0];
        if (line.error || item.error || !selected) {
          setReady(false);
          return;
        }
        if (service?.concierge_request_id) {
          void navigate({
            to: "/admin/service-requests/$requestId",
            params: { requestId: service.concierge_request_id },
            replace: true,
          });
          return;
        }
        if (selected.kind === "shoot") {
          void navigate({
            to: "/admin/photoshoots/$shootId",
            params: { shootId: appointment },
            replace: true,
          });
          return;
        }
        setReady(selected.kind === "assistance");
      },
      () => {
        if (active) setReady(false);
      },
    );
    return () => {
      active = false;
    };
  }, [appointment, navigate]);
  return (
    <>
      <Link to="/admin/service-requests" className="text-primary underline">
        All service requests
      </Link>
      {ready === undefined ? (
        <p role="status" className="mt-4">
          Opening service request.
        </p>
      ) : !ready ? (
        <p className="mt-4" role="alert">
          This service appointment could not be opened.
        </p>
      ) : (
        <>
          <h1 className="mt-4 text-3xl font-semibold text-primary">
            Service / listing assistance details
          </h1>
          <Tabs defaultValue="service" className="mt-4">
            <TabsList className="flex h-auto flex-wrap justify-start">
              <TabsTrigger value="service">Service details</TabsTrigger>
              <TabsTrigger value="appointment">Schedule</TabsTrigger>
              <TabsTrigger value="followup">Follow-up</TabsTrigger>
            </TabsList>
            <TabsContent value="service">
              <OwnerServices admin appointment={appointment} />
            </TabsContent>
            <TabsContent value="appointment">
              <Appointments role="admin" kind="assistance" focusId={appointment} />
            </TabsContent>
            <TabsContent value="followup">
              <AppointmentFollowups appointment={appointment} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </>
  );
}
