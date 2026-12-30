import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { SellerAvailability } from "@/components/property/ListingTerms";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/seller/availability")({ component: AvailabilityPage });
type Property = {
  id: string;
  title: string;
  ref_code: string;
  updated_at: string;
  visit_availability: unknown;
};
function AvailabilityPage() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const result = await supabase.rpc("my_listings");
    setLoaded(true);
    if (result.error) setFailed(true);
    else {
      setFailed(false);
      setProperties((result.data ?? []) as unknown as Property[]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <SellerAccountShell>
      <h1 className="text-3xl font-semibold tracking-tight text-primary">My Availability</h1>
      <p className="mt-2 text-muted-foreground">
        Tell Nimra when you can provide access. Set regular time windows and any exceptions for each
        property.
      </p>
      {failed ? (
        <p role="alert" className="mt-6">
          Availability could not be loaded.
        </p>
      ) : !loaded ? (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          Loading property availability…
        </p>
      ) : properties.length ? (
        <div className="mt-6 space-y-5">
          {properties.map((property) => (
            <section key={property.id} className="rounded-xl border bg-card p-5">
              <Link
                to="/seller/property/$propertyId"
                params={{ propertyId: property.id }}
                className="font-semibold text-primary hover:underline"
              >
                {property.title}
              </Link>
              <p className="text-xs text-muted-foreground">{property.ref_code}</p>
              <div className="mt-4 border-t pt-4">
                <SellerAvailability key={property.updated_at} property={property} refresh={load} />
              </div>
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-6 rounded-xl border bg-card p-6 text-muted-foreground">
          Add a property before setting visit availability.{" "}
          <Link to="/seller/dashboard" className="font-medium text-primary underline">
            Return to your dashboard
          </Link>
        </p>
      )}
    </SellerAccountShell>
  );
}
