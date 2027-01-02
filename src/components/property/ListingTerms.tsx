import {
  days,
  propertyAccessOptions,
  periods,
  readTerms,
  isResidentialRental,
  rentalUseKeys,
  rentalUseLabels,
  rentalUseOptions,
  occupancyOptions,
  vastuOptions,
  specificationKeys,
  specificationLabels,
  existingSpecificationKeys,
  existingSpecificationLabels,
  availabilityDateInIndia,
  propertyAgeOptions,
  type Terms,
  type Slots,
} from "@/lib/listing-terms";
import { useState } from "react";
import {
  FACING_OPTIONS,
  FURNISHING_OPTIONS,
  PARKING_OPTIONS,
  POSSESSION_OPTIONS,
} from "@/lib/constants";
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
  part = "all",
  ownerReview = false,
}: {
  value: Terms;
  onChange: (v: Terms) => void;
  category: string;
  purpose: string;
  part?: "all" | "pricing" | "specifications";
  ownerReview?: boolean;
}) {
  const f = value.values;
  const pricing = part !== "specifications";
  const specifications = part !== "pricing";
  const [customDays, setCustomDays] = useState("");
  const setAvailableAfter = (days: number) => {
    if (!Number.isSafeInteger(days) || days < 0 || days > 3650) return;
    onChange({ ...value, values: { ...f, available_from: availabilityDateInIndia(days) } });
  };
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
              <option key={o} value={o}>
                {o || "Not specified"}
              </option>
            ))}
          </select>
        ) : key === "available_from" ? (
          <Input type="date" {...props} />
        ) : (
          <Input
            type="number"
            min={key === "maximum_occupants" ? 1 : 0}
            step={
              key.endsWith("months") ||
              key === "maximum_occupants" ||
              ["balconies", "bathrooms", "parking_spaces"].includes(key)
                ? 1
                : "any"
            }
            {...props}
          />
        )}
      </label>
    );
  }
  function note(key: keyof typeof specificationLabels) {
    return (
      <label className="grid gap-1 text-sm font-medium">
        {specificationLabels[key]}
        <Textarea
          maxLength={500}
          value={f[key] || ""}
          onChange={(event) => onChange({ ...value, values: { ...f, [key]: event.target.value } })}
        />
      </label>
    );
  }
  return (
    <section className="col-span-full space-y-4">
      {pricing && (
        <div className="grid gap-4 sm:grid-cols-2">
          {field("negotiable", "Price negotiable?", ["No", "Yes"])}
          {field("maintenance", "Maintenance (₹)")}
          {field("maintenance_frequency", "Maintenance frequency", periods)}
          {purpose !== "sell" && field("included", "Maintenance charges", ["Separate", "Included"])}
          {purpose !== "sell" && (
            <>
              {field("deposit", "Security deposit (₹)")}
              {field("agreement_months", "Agreement duration (months)")}
              {field("lock_months", "Lock-in period (months)")}
            </>
          )}
          {purpose === "lease" &&
            field("lease_frequency", "Lease payment frequency", [...periods, "Upfront"])}
          {field("available_from", specificationLabels.available_from)}
          {purpose !== "sell" && (
            <div className="col-span-full space-y-2">
              <p className="text-sm font-medium">Quick move-in dates (IST)</p>
              <div className="flex flex-wrap gap-2">
                {[0, 10, 15, 30].map((days) => (
                  <Button
                    key={days}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setAvailableAfter(days)}
                  >
                    {days === 0 ? "Immediately" : `After ${days} days`}
                  </Button>
                ))}
              </div>
              <div className="flex items-end gap-2">
                <label className="grid max-w-44 gap-1 text-sm">
                  Custom number of days
                  <Input
                    type="number"
                    min={0}
                    max={3650}
                    step={1}
                    value={customDays}
                    onChange={(event) => setCustomDays(event.target.value)}
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    !customDays ||
                    !Number.isInteger(Number(customDays)) ||
                    Number(customDays) < 0 ||
                    Number(customDays) > 3650
                  }
                  onClick={() => setAvailableAfter(Number(customDays))}
                >
                  Set date
                </Button>
              </div>
            </div>
          )}
          {purpose !== "sell" && field("notice_months", specificationLabels.notice_months)}
          {note("availability_note")}
          {note("maintenance_note")}
        </div>
      )}
      {specifications && (
        <fieldset className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
          <legend className="px-1 font-semibold text-primary">Property specifications</legend>
          {category === "plot" && (
            <>
              {field("plot_area", "Plot area")}
              {field("plot_unit", "Plot unit", ["sq. ft.", "sq. m.", "Guntha", "Acre"])}
            </>
          )}
          {category !== "plot" && field("vastu", "Vastu (owner declared)", ["", ...vastuOptions])}
          {category !== "plot" &&
            (["balconies", "bathrooms", "parking_spaces"] as const).map((key) => (
              <div key={key}>{field(key, specificationLabels[key])}</div>
            ))}
          {category !== "plot" &&
            field("parking", "Parking", [...new Set(["", ...PARKING_OPTIONS, f["parking"] || ""])])}
          {category !== "plot" &&
            existingSpecificationKeys.map((key) => (
              <label key={key} className="grid gap-1 text-sm font-medium">
                {existingSpecificationLabels[key]}
                {key === "property_age" ? (
                  <select
                    className="h-10 rounded-md border bg-card px-3"
                    value={f[key] || ""}
                    onChange={(event) =>
                      onChange({ ...value, values: { ...f, [key]: event.target.value } })
                    }
                  >
                    {Array.from(new Set(["", ...propertyAgeOptions, f[key] || ""])).map(
                      (option) => (
                        <option key={option} value={option}>
                          {option || "Not specified"}
                        </option>
                      ),
                    )}
                  </select>
                ) : key === "facing" ? (
                  <select
                    className="h-10 rounded-md border bg-card px-3"
                    value={f[key] || ""}
                    onChange={(event) =>
                      onChange({ ...value, values: { ...f, [key]: event.target.value } })
                    }
                  >
                    {Array.from(new Set(["", ...FACING_OPTIONS, f[key] || ""])).map((direction) => (
                      <option key={direction} value={direction}>
                        {direction || "Not specified"}
                      </option>
                    ))}
                  </select>
                ) : key === "furnishing" || (ownerReview && key === "possession_status") ? (
                  <select
                    className="h-10 rounded-md border bg-card px-3"
                    value={f[key] || ""}
                    onChange={(event) =>
                      onChange({ ...value, values: { ...f, [key]: event.target.value } })
                    }
                  >
                    {Array.from(
                      new Set([
                        "",
                        ...(key === "furnishing" ? FURNISHING_OPTIONS : POSSESSION_OPTIONS),
                        f[key] || "",
                      ]),
                    ).map((option) => (
                      <option key={option} value={option}>
                        {option || "Not specified"}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    type={key === "floor_number" || key === "total_floors" ? "number" : "text"}
                    step={1}
                    min={key === "total_floors" ? 0 : undefined}
                    maxLength={100}
                    value={f[key] || ""}
                    onChange={(event) =>
                      onChange({ ...value, values: { ...f, [key]: event.target.value } })
                    }
                  />
                )}
              </label>
            ))}
        </fieldset>
      )}
      {specifications && isResidentialRental(category, purpose) && (
        <fieldset className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
          <legend className="px-1 font-semibold text-primary">
            Owner-declared rental conditions
          </legend>
          {rentalUseKeys.map((key) => (
            <div key={key}>{field(key, rentalUseLabels[key], ["", ...rentalUseOptions[key]])}</div>
          ))}
          {field("maximum_occupants", "Maximum occupants")}
          {note("property_rules")}
          <fieldset className="col-span-full">
            <legend className="text-sm font-medium">Preferred occupancy arrangement</legend>
            <p className="mb-2 text-sm text-muted-foreground">
              Optional preferences. Anyone can enquire.
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {occupancyOptions.map((option) => {
                const current = f["occupancy"]?.split("|").filter(Boolean) ?? [];
                return (
                  <label key={option} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={current.includes(option)}
                      onChange={(event) => {
                        const selected = event.target.checked
                          ? option === "No preference"
                            ? [option]
                            : [...current.filter((value) => value !== "No preference"), option]
                          : current.filter((value) => value !== option);
                        onChange({ ...value, values: { ...f, occupancy: selected.join("|") } });
                      }}
                    />
                    {option}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </fieldset>
      )}
      {pricing && (
        <div className="space-y-3 rounded-xl bg-secondary/60 p-4">
          <h3 className="font-semibold text-primary">Private · Owner and Nimra team only</h3>
          {f["negotiable"] === "Yes" && (
            <>
              {field("minimum", "Minimum acceptable price (₹)")}
              <p className="text-sm text-muted-foreground">
                Nimra uses this during negotiations. Buyers and tenants won’t see it.
              </p>
            </>
          )}
          {!ownerReview && (
            <label className="grid gap-1 text-sm">
              Private pricing notes
              <Textarea
                maxLength={1500}
                value={f["notes"]}
                onChange={(e) => onChange({ ...value, values: { ...f, notes: e.target.value } })}
              />
            </label>
          )}
          <Availability value={value.visits} change={(visits) => onChange({ ...value, visits })} />
        </div>
      )}
    </section>
  );
}
export function Availability({
  value: v,
  change,
  timingOnly = false,
}: {
  value: Slots;
  change: (v: Slots) => void;
  timingOnly?: boolean;
}) {
  const [date, setDate] = useState("");
  return (
    <details className="rounded-lg border bg-card p-3">
      <summary className="cursor-pointer font-medium text-primary">
        Preferred visit times · Private
      </summary>
      <p className="my-2 text-xs text-muted-foreground">
        Tell us when you’re available so Nimra can coordinate guided visits without disturbing your
        schedule. Times are in IST.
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
      {!timingOnly && (
        <>
          <label className="mt-3 block text-sm">
            Who will provide access?
            <select
              className="block h-10 w-full rounded border bg-background px-3 pr-9"
              value={v.access ?? ""}
              onChange={(event) => change({ ...v, access: event.target.value })}
            >
              <option value="">Discuss access with Nimra</option>
              {propertyAccessOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <label className="mt-3 block text-sm">
            Private access instructions
            <Textarea
              maxLength={1000}
              value={v.instructions}
              onChange={(e) => change({ ...v, instructions: e.target.value })}
            />
          </label>
        </>
      )}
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
    ...rentalUseKeys.map((key) => [rentalUseLabels[key], f[key]]),
    ["Maximum occupants", f["maximum_occupants"]],
    ["Preferred occupancy", f["occupancy"]?.split("|").join(", ")],
    ["Vastu (owner declared)", f["vastu"]],
    ...specificationKeys.map((key) => [specificationLabels[key], f[key]]),
    ...existingSpecificationKeys.map((key) => [existingSpecificationLabels[key], f[key]]),
  ];
  if (!publicOnly)
    entries.push(
      ["Private minimum", f["minimum"] && "₹" + f["minimum"]],
      ["Private pricing notes", f["notes"]],
      ...days.map((d) => [d, v.days[d]?.join(", ")]),
      ["Visit length", v.duration && v.duration + " min"],
      ["Unavailable", v.dates.join(", ")],
      ["Property access", v.access ?? ""],
      ["Private access instructions", v.instructions],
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
