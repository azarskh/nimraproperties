import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { VisitOperatingPolicy } from "./VisitOperatingPolicy";

export function VisitSettings() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Settings2 aria-hidden="true" /> Visit settings
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Visit settings</DialogTitle>
          <DialogDescription>
            Set when Nimra can arrange visits. All new guided visits and tours are free.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Link
            to="/admin/availability"
            className="inline-flex min-h-10 items-center text-sm font-medium underline"
          >
            Manage Admin availability and blocked time
          </Link>
          <GuidedVisitCapacity />
          <VisitOperatingPolicy />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function GuidedVisitCapacity() {
  const [capacity, setCapacity] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function capacityRpc(value?: number) {
    return await (
      supabase.rpc as unknown as (
        name: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: unknown }>
    )("admin_guided_visit_capacity", value === undefined ? {} : { capacity: value });
  }
  useEffect(() => {
    let live = true;
    void capacityRpc().then(({ data, error }) => {
      if (live) {
        if (error || typeof data !== "number") setFailed(true);
        else setCapacity(data);
      }
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="rounded-xl border p-4 space-y-2">
      <h3 className="font-semibold text-primary">Group visit capacity</h3>
      <p className="text-sm text-muted-foreground">
        Maximum seekers who can visit the same property during one 30-minute slot. Other properties
        remain unavailable at that time.
      </p>
      {failed ? (
        <p role="alert" className="text-destructive text-sm">
          Could not load group capacity.
        </p>
      ) : capacity === null ? (
        <p role="status" className="text-sm">
          Loading capacity…
        </p>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !Number.isInteger(capacity) || capacity < 1 || capacity > 30) return;
            setBusy(true);
            try {
              const { error, data } = await capacityRpc(capacity);
              if (error || typeof data !== "number")
                toast.error("Could not update capacity. Check existing reservations.");
              else {
                setCapacity(data);
                toast.success("Group capacity saved.");
              }
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block text-sm">
            Seekers per group
            <Input
              type="number"
              min={1}
              max={30}
              value={capacity}
              required
              onChange={(e) => setCapacity(Number(e.target.value))}
              className="w-28"
            />
          </label>
          <Button type="submit" disabled={busy}>
            Save capacity
          </Button>
        </form>
      )}
    </section>
  );
}
