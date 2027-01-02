import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { OwnerServices } from "@/components/OwnerServices";
import { Appointments } from "@/components/Appointments";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { supabase } from "@/integrations/supabase/client";

export function SellerServicePage({
  kind,
  title,
  description,
  appointment,
  service,
}: {
  kind: "visit" | "shoot" | "assistance";
  title: string;
  description: string;
  appointment?: string | undefined;
  service?: string | undefined;
}) {
  const [properties, setProperties] = useState<{ id: string; title: string; status: string }[]>([]);
  useEffect(() => {
    let active = true;
    void supabase.rpc("my_listings").then(({ data }) => {
      if (active)
        setProperties(
          ((data ?? []) as unknown as { id: string; title: string; status: string }[]).map(
            ({ id, title, status }) => ({
              id,
              title,
              status,
            }),
          ),
        );
    });
    return () => {
      active = false;
    };
  }, []);
  const to =
    kind === "assistance"
      ? "/seller/assistance"
      : kind === "shoot"
        ? "/seller/photoshoots"
        : "/seller/visits";
  return (
    <SellerAccountShell>
      {appointment && (
        <Link
          to={to}
          search={{}}
          className="mb-3 inline-flex min-h-10 items-center text-sm font-medium text-primary underline"
        >
          Back to {title}
        </Link>
      )}
      <h1 className="text-3xl font-semibold text-primary">
        {appointment
          ? kind === "assistance"
            ? "Service request details"
            : kind === "shoot"
              ? "Photoshoot Details"
              : "Site Visit Details"
          : title}
      </h1>
      {!appointment && <p className="mt-2 text-muted-foreground">{description}</p>}
      {kind === "assistance" && (
        <OwnerServices
          properties={properties}
          initialService={service}
          {...(appointment ? { appointment } : {})}
        />
      )}
      <Appointments
        role="seller"
        kind={kind}
        properties={properties}
        focusId={appointment}
        detailLink={
          kind === "assistance"
            ? undefined
            : (id) => (
                <Link
                  className="font-medium text-primary underline"
                  to={to}
                  search={{ appointment: id }}
                >
                  View details
                </Link>
              )
        }
      />
    </SellerAccountShell>
  );
}
