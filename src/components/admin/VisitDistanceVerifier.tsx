import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export function VisitDistanceVerifier({
  propertyId,
  onBusyChange,
}: {
  propertyId: string;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  const [distance, setDistance] = useState("");
  useEffect(() => {
    let current = true;
    void supabase
      .from("verified_property_distances" as never)
      .select("distance_km,invalidated_at")
      .eq("property_id", propertyId)
      .maybeSingle()
      .then(({ data }) => {
        const existing = data as { distance_km: number; invalidated_at: string | null } | null;
        if (current && existing && !existing.invalidated_at)
          setDistance(String(existing.distance_km));
      });
    return () => {
      current = false;
    };
  }, [propertyId]);
  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer font-semibold text-primary">
        Visit distance verification
      </summary>
      <form
        className="mt-4 space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const data = new FormData(event.currentTarget);
          const distance = String(data.get("kilometres") ?? "").trim();
          const kilometres = Number(distance);
          if (!distance || !Number.isFinite(kilometres) || kilometres < 0 || kilometres > 1000) {
            toast.error("Enter a valid one-way distance.");
            return;
          }
          setBusy(true);
          try {
            const { error } = await supabase.rpc("verify_property_distance", {
              property: propertyId,
              kilometres,
            });
            if (error)
              toast.error(
                error.message === "Configure the service origin first"
                  ? error.message
                  : "Could not verify the distance.",
              );
            else toast.success("Visit distance verified.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-muted-foreground">
          Enter the one-way Google Maps driving distance from the configured public Dhanori landmark
          for internal routing only. Guided visits remain free.
        </p>
        <label className="grid gap-1 text-sm">
          Verified distance (km)
          <Input
            name="kilometres"
            type="number"
            min={0}
            max={1000}
            step="any"
            required
            value={distance}
            onChange={(event) => setDistance(event.target.value)}
          />
        </label>
        <Button disabled={busy}>Save verified distance</Button>
      </form>
    </details>
  );
}
