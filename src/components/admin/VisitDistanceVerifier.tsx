import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export function VisitDistanceVerifier({ propertyId }: { propertyId: string }) {
  const [busy, setBusy] = useState(false);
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
          const override = String(data.get("override") ?? "").trim();
          const reason = String(data.get("reason") ?? "").trim();
          const kilometres = Number(distance);
          if (!distance || !Number.isFinite(kilometres) || kilometres < 0 || kilometres > 1000) {
            toast.error("Enter a valid one-way distance.");
            return;
          }
          if (
            override &&
            (!/^\d+(\.\d{1,2})?$/.test(override) || Number(override) > 100000 || reason.length < 5)
          ) {
            toast.error("Enter a valid exception amount and a reason.");
            return;
          }
          setBusy(true);
          try {
            const { error } = await supabase.rpc("verify_property_distance", {
              property: propertyId,
              kilometres,
              ...(override ? { override_paise: Math.round(Number(override) * 100), reason } : {}),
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
          Enter the one-way Google Maps driving distance from the configured public Dhanori
          landmark.
        </p>
        <label className="grid gap-1 text-sm">
          Verified distance (km)
          <Input name="kilometres" type="number" min={0} max={1000} step="any" required />
        </label>
        <label className="grid gap-1 text-sm">
          Manual exception amount (₹, optional)
          <Input name="override" inputMode="decimal" />
        </label>
        <label className="grid gap-1 text-sm">
          Exception reason
          <Input name="reason" maxLength={500} />
        </label>
        <Button disabled={busy}>Save verified distance</Button>
      </form>
    </details>
  );
}
