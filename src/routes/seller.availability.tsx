import { Button } from "@/components/ui/button";
import { readTerms } from "@/lib/listing-terms";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { Availability, SellerAvailability } from "@/components/property/ListingTerms";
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
  const [selected, setSelected] = useState<string[]>([]);
  const [timing, setTiming] = useState(() => readTerms().visits);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ failed: boolean; text: string }>();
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
          <details className="rounded-xl border bg-card p-5">
            <summary className="cursor-pointer font-semibold text-primary">
              Apply the same availability to multiple properties
            </summary>
            <form
              className="mt-4 space-y-3"
              onSubmit={async (event) => {
                event.preventDefault();
                if (saving || !selected.length) return;
                const targets = properties
                  .filter((property) => selected.includes(property.id))
                  .map(({ id, updated_at }) => ({ id, version: updated_at }));
                if (targets.length !== selected.length) {
                  setMessage({
                    failed: true,
                    text: "Your listings changed. Check your selection and try again.",
                  });
                  return;
                }
                setSaving(true);
                setMessage(undefined);
                try {
                  const { error } = await supabase.rpc("save_owner_availability_bulk", {
                    targets,
                    schedule: { days: timing.days, dates: timing.dates, duration: timing.duration },
                  });
                  if (error) throw error;
                  setMessage({
                    failed: false,
                    text: "Availability saved. Any existing appointments and access instructions are unchanged.",
                  });
                  await load();
                } catch {
                  setMessage({
                    failed: true,
                    text: "Nothing was saved. Refresh the listings and check the times and dates.",
                  });
                } finally {
                  setSaving(false);
                }
              }}
            >
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Choose properties</legend>
                {properties.map((property) => (
                  <label key={property.id} className="flex min-h-9 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selected.includes(property.id)}
                      disabled={saving}
                      onChange={(event) =>
                        setSelected((ids) =>
                          event.target.checked
                            ? [...ids, property.id]
                            : ids.filter((id) => id !== property.id),
                        )
                      }
                    />
                    {property.title} · {property.ref_code}
                  </label>
                ))}
              </fieldset>
              <Availability value={timing} change={setTiming} timingOnly />
              <p className="text-xs text-muted-foreground">
                Saving replaces the preferred times and unavailable dates on these properties.
              </p>
              <Button disabled={saving || !selected.length}>
                {saving ? "Saving…" : `Apply to ${selected.length} selected`}
              </Button>
              {message && (
                <p role={message.failed ? "alert" : "status"} className="text-sm">
                  {message.text}
                </p>
              )}
            </form>
          </details>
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
