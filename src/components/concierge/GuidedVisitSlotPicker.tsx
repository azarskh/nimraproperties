import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export type GuidedChoice = { id: string; title: string; locality?: string };
export type GuidedSelection = { property_id: string; date: string; time: string };
const slotSchema = z.array(
  z.object({ time: z.string(), starts_at: z.string(), places_remaining: z.number() }),
);
type Slot = z.infer<typeof slotSchema>[number];
export const receiptSchema = z.array(
  z.object({
    id: z.string(),
    reference: z.string(),
    property_id: z.string(),
    property_title: z.string(),
    starts_at: z.string(),
    ends_at: z.string(),
    status: z.string(),
  }),
);
export type VisitReceipt = z.infer<typeof receiptSchema>;

export function GuidedVisitReceipt({
  receipts,
  onDone,
}: {
  receipts: VisitReceipt;
  onDone: () => void;
}) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" role="status">
      <h2 className="text-lg font-semibold text-primary">Request received</h2>
      <ul className="space-y-2">
        {receipts.map((item) => (
          <li className="rounded-md border p-3 text-sm" key={item.id}>
            <strong>{item.property_title}</strong>
            <p>
              {new Date(item.starts_at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              IST
            </p>
            <p className="text-xs text-muted-foreground">{item.reference}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        A Nimra representative will get in touch soon.
      </p>
      <Button type="button" onClick={onDone}>
        Done
      </Button>
    </section>
  );
}

function VisitSlot({
  choice,
  value,
  onChange,
  other,
  disabled,
}: {
  choice: GuidedChoice;
  value: GuidedSelection;
  onChange: (v: GuidedSelection) => void;
  other: GuidedSelection[];
  disabled?: boolean;
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  useEffect(() => {
    if (!value.date) {
      setSlots(null);
      return;
    }
    let active = true;
    setSlots(null);
    setError(false);
    void supabase.rpc("guided_visit_slots", { property: choice.id, visit_date: value.date }).then(
      ({ data, error }) => {
        if (!active) return;
        const parsed = slotSchema.safeParse(data);
        if (error || !parsed.success) {
          setError(true);
          setSlots([]);
        } else setSlots(parsed.data);
      },
      () => {
        if (active) {
          setError(true);
          setSlots([]);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [choice.id, value.date, attempt]);
  const available =
    slots?.filter((item) => !other.some((ch) => ch.date === value.date && ch.time === item.time)) ??
    [];
  const selectedAvailable = available.some((item) => item.time === value.time);
  useEffect(() => {
    if (value.time && slots !== null && !selectedAvailable) onChange({ ...value, time: "" });
  }, [value, slots, selectedAvailable, onChange]);
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <h3 className="font-semibold text-sm">{choice.title}</h3>
      {choice.locality && <p className="text-xs text-muted-foreground">{choice.locality}</p>}
      <label className="block space-y-1 text-sm">
        Visit date
        <Input
          type="date"
          min={today}
          value={value.date}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, date: e.target.value, time: "" })}
          required
        />
      </label>
      {value.date && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Available 30-minute time slots (IST)</p>
          {slots === null ? (
            <p role="status" className="text-sm text-muted-foreground">
              Checking availability…
            </p>
          ) : error ? (
            <div className="space-y-1">
              <p role="alert" className="text-sm">
                Could not load times.
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => retry((i) => i + 1)}>
                Retry
              </Button>
            </div>
          ) : !available.length ? (
            <p className="text-sm">No times available on this date. Choose another day.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {available.map((item) => (
                <Button
                  key={item.time}
                  type="button"
                  variant={value.time === item.time ? "default" : "outline"}
                  aria-pressed={value.time === item.time}
                  disabled={disabled}
                  onClick={() => onChange({ ...value, time: item.time })}
                >
                  {new Date(item.starts_at).toLocaleTimeString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
export function GuidedVisitSlotPicker({
  choices,
  selections,
  onChange,
  disabled,
}: {
  choices: GuidedChoice[];
  selections: GuidedSelection[];
  onChange: (v: GuidedSelection[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3">
      {choices.map((choice) => {
        const selection = selections.find((item) => item.property_id === choice.id) ?? {
          property_id: choice.id,
          date: "",
          time: "",
        };
        return (
          <VisitSlot
            key={choice.id}
            choice={choice}
            value={selection}
            other={selections.filter((item) => item.property_id !== choice.id)}
            disabled={!!disabled}
            onChange={(next) =>
              onChange([...selections.filter((item) => item.property_id !== choice.id), next])
            }
          />
        );
      })}
    </div>
  );
}
