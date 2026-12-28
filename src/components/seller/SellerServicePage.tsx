import { useEffect, useState } from "react";
import { Appointments } from "@/components/Appointments";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { supabase } from "@/integrations/supabase/client";

export function SellerServicePage({
  kind,
  title,
  description,
}: {
  kind: "visit" | "shoot" | "assistance";
  title: string;
  description: string;
}) {
  const [properties, setProperties] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    let active = true;
    void supabase.rpc("my_listings").then(({ data }) => {
      if (active)
        setProperties(
          ((data ?? []) as unknown as { id: string; title: string }[]).map(({ id, title }) => ({
            id,
            title,
          })),
        );
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <SellerAccountShell>
      <h1 className="text-3xl font-semibold text-primary">{title}</h1>
      <p className="mt-2 text-muted-foreground">{description}</p>
      <Appointments role="seller" kind={kind} properties={properties} />
    </SellerAccountShell>
  );
}
