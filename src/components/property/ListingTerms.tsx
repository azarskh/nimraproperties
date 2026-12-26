import { days, periods, readTerms, type Terms, type Slots } from "@/lib/listing-terms";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export function BuiltArea({ value, onChange }: { value: Terms; onChange: (v: Terms) => void }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      Built-up area (sq ft)
      <Input
        type="number"
        name="builtup_area"
        step="any"
        min={0}
        value={value.values["builtup_area"] || ""}
        onChange={(e) =>
          onChange({ ...value, values: { ...value.values, builtup_area: e.target.value } })
        }
      />
    </label>
  );
}
export function ListingTerms({
  value,
  onChange,
  category,
  purpose,
}: {
  value: Terms;
  onChange: (v: Terms) => void;
  category: string;
  purpose: string;
}) {
  const f = value.values;
  function field(key: string, label: string, options?: string[]) {
    const props = {
      value: f[key] || options?.[0] || "",
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        onChange({ ...value, values: { ...f, [key]: e.target.value } }),
    };
    return (
      <label className="grid gap-1 text-sm font-medium">
        {label}
        {options ? (
          <select className="h-10 rounded-md border bg-card px-3" {...props}>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <Input type="number" min={0} step={key.endsWith("months") ? 1 : "any"} {...props} />
        )}
      </label>
    );
  }
  return (
    <section className="col-span-full space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {category === "plot" && (
          <>
            {field("plot_area", "Plot area")}
            {field("plot_unit", "Plot unit", ["sq. ft.", "sq. m.", "Guntha", "Acre"])}
          </>
        )}
        {field("negotiable", "Price negotiable?", ["No", "Yes"])}
        {field("maintenance", "Maintenance (₹)")}
        {field("maintenance_frequency", "Maintenance frequency", periods)}
        {field("included", "Maintenance charges", ["Separate", "Included"])}
        {purpose !== "sell" && (
          <>
            {field("deposit", "Security deposit (₹)")}
            {field("agreement_months", "Agreement duration (months)")}
            {field("lock_months", "Lock-in period (months)")}
          </>
        )}
        {purpose === "lease" &&
          field("lease_frequency", "Lease payment frequency", [...periods, "Upfront"])}
      </div>
      <div className="space-y-3 rounded-xl bg-secondary/60 p-4">
        <h3 className="font-semibold text-primary">Private · Seller and Nimra team only</h3>
        {field("minimum", "Minimum acceptable price (₹)")}
        <label className="grid gap-1 text-sm">
          Private pricing notes
          <Textarea
            maxLength={1500}
            value={f["notes"]}
            onChange={(e) => onChange({ ...value, values: { ...f, notes: e.target.value } })}
          />
        </label>
        <Availability value={value.visits} change={(visits) => onChange({ ...value, visits })} />
      </div>
    </section>
  );
}
function Availability({ value: v, change }: { value: Slots; change: (v: Slots) => void }) {
  const [date, setDate] = useState("");
  return (
    <details className="rounded-lg border bg-card p-3">
      <summary className="cursor-pointer font-medium text-primary">
        Preferred visit times · Private
      </summary>
      <p className="my-2 text-xs text-muted-foreground">
        Choose preferred start times in India. This does not book visits.
      </p>
      {days.map((day) => {
        const times = v.days[day] ?? [];
        const set = (items: string[]) => change({ ...v, days: { ...v.days, [day]: items } });
        return (
          <div key={day} className="border-b py-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!!times.length}
                onChange={(e) => set(e.target.checked ? ["10:00"] : [])}
              />
              {day}
            </label>
            {times.map((time, i) => (
              <div className="mt-2 flex gap-2" key={i}>
                <Input
                  aria-label={day + " start " + (i + 1)}
                  type="time"
                  required
                  value={time}
                  onChange={(e) => set(times.map((x, j) => (j === i ? e.target.value : x)))}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => set(times.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </div>
            ))}
            {!!times.length && (
              <Button type="button" variant="link" onClick={() => set([...times, ""])}>
                + Add time
              </Button>
            )}
          </div>
        );
      })}
      <label className="mt-3 block text-sm">
        Visit duration (minutes)
        <Input
          type="number"
          min="1"
          max="1440"
          value={v.duration}
          onChange={(e) => change({ ...v, duration: e.target.value })}
        />
      </label>
      <label className="mt-3 block text-sm">
        Unavailable dates
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <Button
        type="button"
        variant="link"
        disabled={!date}
        onClick={() => {
          change({ ...v, dates: [...new Set([...v.dates, date])].sort() });
          setDate("");
        }}
      >
        Add date
      </Button>
      {v.dates.map((d) => (
        <Button
          className="m-1"
          type="button"
          key={d}
          variant="outline"
          onClick={() => change({ ...v, dates: v.dates.filter((x) => x !== d) })}
        >
          {d} ×
        </Button>
      ))}
      <label className="mt-3 block text-sm">
        Visit instructions
        <Textarea
          maxLength={1000}
          value={v.instructions}
          onChange={(e) => change({ ...v, instructions: e.target.value })}
        />
      </label>
    </details>
  );
}
export function TermsSummary({
  data,
  publicOnly = false,
}: {
  data: unknown;
  publicOnly?: boolean;
}) {
  const { values: f, visits: v } = readTerms(data);
  const entries = [
    ["Negotiable", f["negotiable"]],
    ["Built-up area", f["builtup_area"] && f["builtup_area"] + " sq ft"],
    ["Plot area", f["plot_area"] && f["plot_area"] + " " + f["plot_unit"]],
    [
      "Maintenance",
      f["maintenance"] &&
        "₹" +
          f["maintenance"] +
          " · " +
          (f["maintenance_frequency"] || "Monthly") +
          " · " +
          f["included"],
    ],
    ["Deposit", f["deposit"] && "₹" + f["deposit"]],
    ["Agreement", f["agreement_months"] && f["agreement_months"] + " months"],
    ["Lock-in", f["lock_months"] && f["lock_months"] + " months"],
    ["Lease payments", f["lease_frequency"]],
  ];
  if (!publicOnly)
    entries.push(
      ["Private minimum", f["minimum"] && "₹" + f["minimum"]],
      ["Private pricing notes", f["notes"]],
      ...days.map((d) => [d, v.days[d]?.join(", ")]),
      ["Visit length", v.duration && v.duration + " min"],
      ["Unavailable", v.dates.join(", ")],
      ["Visit instructions", v.instructions],
    );
  return (
    <dl className="my-4 grid gap-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2">
      {entries.map(([label, val]) =>
        val ? (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words font-medium">{val}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}
export function SellerAvailability({
  property,
  refresh,
}: {
  property: { id: string; updated_at: string };
  refresh: () => Promise<void>;
}) {
  const [value, set] = useState(() => readTerms(property).visits);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        const { error } = await supabase.rpc("save_availability", {
          pid: property.id,
          slots: value,
          version: property.updated_at,
        });
        if (error) toast.error("Could not save. Refresh the listing and try again.");
        else {
          toast.success("Visit preferences saved.");
          await refresh();
        }
        setBusy(false);
      }}
    >
      <Availability value={value} change={set} />
      <Button size="sm" variant="outline" disabled={busy}>
        Save visit preferences
      </Button>
    </form>
  );
}
