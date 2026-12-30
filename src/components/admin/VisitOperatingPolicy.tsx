import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const timingFields = [
  ["visit_minutes", "Minutes per property", 5, 480],
  ["travel_buffer_minutes", "Travel buffer (minutes)", 30, 240],
  ["advance_days", "Advance booking window (days)", 1, 90],
  ["minimum_notice_minutes", "Minimum notice (minutes)", 0, 1440],
  ["same_day_payment_minutes", "Same-day payment deadline (minutes)", 5, 120],
] as const;
const feeFields = [
  ["fee_through_10", "Over 5–10 km"],
  ["fee_through_15", "Above 10–15 km"],
  ["fee_through_20", "Above 15–20 km"],
  ["fee_through_25", "Above 20–25 km"],
  ["fee_through_30", "Above 25–30 km"],
] as const;
const schema = z.object({
  opens_at: z.string(),
  closes_at: z.string(),
  working_days: z.array(z.number()),
  visit_minutes: z.number(),
  travel_buffer_minutes: z.number(),
  advance_days: z.number(),
  minimum_notice_minutes: z.number(),
  same_day_payment_minutes: z.number(),
  fee_through_10: z.number(),
  fee_through_15: z.number(),
  fee_through_20: z.number(),
  fee_through_25: z.number(),
  fee_through_30: z.number(),
});
export function VisitOperatingPolicy({ embedded = false }: { embedded?: boolean }) {
  const [open, setOpen] = useState(embedded);
  const [policy, setPolicy] = useState<z.infer<typeof schema> | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setFailed(false);
    setPolicy(null);
    void supabase.rpc("visit_operating_policy").then(({ data }) => {
      if (!active) return;
      const parsed = schema.safeParse(data);
      setPolicy(parsed.success ? parsed.data : null);
      setFailed(!parsed.success);
    });
    return () => {
      active = false;
    };
  }, [open]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_visit_operating_policy", {
        policy: {
          opens_at: String(form.get("opens_at")),
          closes_at: String(form.get("closes_at")),
          working_days: form.getAll("day").map(Number),
          ...Object.fromEntries(timingFields.map(([key]) => [key, Number(form.get(key))])),
          ...Object.fromEntries(
            feeFields.map(([key]) => [key, Math.round(Number(form.get(key)) * 100)]),
          ),
        },
      });
      if (error) toast.error("Check that hours, working days and price bands are valid.");
      else {
        toast.success("Operating policy saved");
        if (!embedded) setOpen(false);
      }
    } finally {
      setBusy(false);
    }
  }

  const content = (
    <>
      {failed && <p role="alert">Could not load the current operating policy.</p>}
      {!failed && !policy && <p role="status">Loading operating policy…</p>}
      {policy && (
        <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              Opens (IST)
              <Input
                name="opens_at"
                type="time"
                required
                defaultValue={policy.opens_at.slice(0, 5)}
              />
            </label>
            <label>
              Closes (IST)
              <Input
                name="closes_at"
                type="time"
                required
                defaultValue={policy.closes_at.slice(0, 5)}
              />
            </label>
          </div>
          <fieldset>
            <legend>Working days</legend>
            <div className="mt-1 flex flex-wrap gap-3">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, index) => (
                <label key={day} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    name="day"
                    value={index + 1}
                    defaultChecked={policy.working_days.includes(index + 1)}
                  />{" "}
                  {day}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-2 sm:grid-cols-2">
            {timingFields.map(([key, label, min, max]) => (
              <label key={key}>
                {label}
                <Input
                  name={key}
                  type="number"
                  required
                  min={min}
                  max={max}
                  defaultValue={policy[key]}
                />
              </label>
            ))}
          </div>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="font-medium">One-way driving distance bands (₹)</legend>
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Up to 5 km is free. Over 30 km requires a custom quote. For a tour, the farthest
              property sets the price.
            </p>
            {feeFields.map(([key, label]) => (
              <label key={key}>
                {label}
                <Input
                  name={key}
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  defaultValue={policy[key] / 100}
                />
              </label>
            ))}
          </fieldset>
          <Button disabled={busy}>Save operating policy</Button>
        </form>
      )}
    </>
  );
  if (embedded) return content;
  return (
    <Dialog open={open} onOpenChange={(value) => !busy && setOpen(value)}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Operating hours and pricing
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Schedule and tariff</DialogTitle>
          <DialogDescription>
            New quotes and proposals use these settings. Accepted visit prices stay locked.
          </DialogDescription>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
