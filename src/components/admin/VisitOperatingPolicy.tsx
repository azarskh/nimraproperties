import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
const timingFields = [
  ["visit_minutes", "Minutes per property", 5, 480],
  ["travel_buffer_minutes", "Travel buffer (minutes)", 30, 240],
  ["advance_days", "Advance booking window (days)", 1, 90],
  ["minimum_notice_minutes", "Minimum notice (minutes)", 0, 1440],
] as const;
const schema = z.object({
  opens_at: z.string(),
  closes_at: z.string(),
  working_days: z.array(z.number()),
  visit_minutes: z.number(),
  travel_buffer_minutes: z.number(),
  advance_days: z.number(),
  minimum_notice_minutes: z.number(),
});
export function VisitOperatingPolicy() {
  const [policy, setPolicy] = useState<z.infer<typeof schema> | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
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
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_free_visit_schedule", {
        policy: {
          opens_at: String(form.get("opens_at")),
          closes_at: String(form.get("closes_at")),
          working_days: form.getAll("day").map(Number),
          ...Object.fromEntries(timingFields.map(([key]) => [key, Number(form.get(key))])),
        },
      });
      if (error)
        toast.error("Could not save. Check that hours, working days and durations are valid.");
      else toast.success("Operating policy saved");
    } finally {
      setBusy(false);
    }
  }

  return (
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
          <Button disabled={busy}>Save operating policy</Button>
        </form>
      )}
    </>
  );
}
