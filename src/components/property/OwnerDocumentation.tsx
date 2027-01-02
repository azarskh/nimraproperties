import { lazy, Suspense, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  documentationAnswers,
  documentLabels,
  ownershipChoices,
  relevantDocuments,
} from "@/lib/private-listing-intake";
import type { Terms } from "@/lib/listing-terms";

const MapPicker = lazy(() =>
  import("@/components/map/MapPicker").then((module) => ({ default: module.MapPicker })),
);
const yesNo = ["Yes", "No"] as const;
type Props = { value: Terms; onChange: (terms: Terms) => void };

export function PrivateLocationFields({
  value,
  onChange,
  showMap = true,
}: Props & { showMap?: boolean }) {
  const [open, setOpen] = useState(false);
  const f = value.values;
  const pin =
    f["latitude"] && f["longitude"]
      ? { lat: Number(f["latitude"]), lng: Number(f["longitude"]) }
      : null;
  return (
    <section className="col-span-full space-y-3 rounded-lg border p-3">
      <h3 className="font-medium text-primary">Exact location Â· Private</h3>
      <p className="text-sm text-muted-foreground">
        Nimra uses this to verify the property. Public maps show an approximate location.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          PIN code (optional)
          <Input
            inputMode="numeric"
            maxLength={6}
            pattern="[1-9][0-9]{5}"
            value={f["pin_code"] ?? ""}
            onChange={(e) => onChange({ ...value, values: { ...f, pin_code: e.target.value } })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Google Maps link (optional)
          <Input
            type="url"
            maxLength={500}
            value={f["maps_url"] ?? ""}
            onChange={(e) => onChange({ ...value, values: { ...f, maps_url: e.target.value } })}
          />
        </label>
      </div>
      {showMap && (
        <details onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer text-sm font-medium text-primary">
            Mark exact location on map
          </summary>
          {open && (
            <Suspense fallback={<p role="status">Loading mapâ€¦</p>}>
              <div className="mt-2">
                <MapPicker
                  value={pin}
                  onChange={({ lat, lng }) =>
                    onChange({
                      ...value,
                      values: { ...f, latitude: String(lat), longitude: String(lng) },
                    })
                  }
                />
                {pin && (
                  <button
                    type="button"
                    className="min-h-9 text-sm text-primary underline"
                    onClick={() =>
                      onChange({ ...value, values: { ...f, latitude: "", longitude: "" } })
                    }
                  >
                    Clear exact pin
                  </button>
                )}
              </div>
            </Suspense>
          )}
        </details>
      )}
    </section>
  );
}

export function OwnerDocumentation({
  category,
  purpose,
  value,
  onChange,
}: Props & { category: string; purpose: string }) {
  const f = value.values;
  function field(key: string, title: string, options: readonly string[]) {
    return (
      <label key={key} className="grid gap-1 text-sm">
        <span>{title}</span>
        <select
          className="min-h-10 w-full rounded-md border bg-background px-3"
          value={f[key] ?? ""}
          onChange={(event) => onChange({ ...value, values: { ...f, [key]: event.target.value } })}
        >
          <option value="">Not provided</option>
          {options.map((choice) => (
            <option key={choice}>{choice}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section className="col-span-full space-y-3 rounded-lg border p-4">
      <h3 className="font-medium text-primary">Documentation &amp; ownership Â· Private</h3>
      <p className="text-sm text-muted-foreground">
        No uploads are required. Nimra checks the information before a deal. Your answers do not
        verify the documents.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("under_loan", "Is the property under a loan?", yesNo)}
        {field("occupancy_status", "Current occupancy", ownershipChoices)}
        {field(
          "follow_up",
          purpose === "sell" ? "Is this an urgent sale?" : "Would you like help finding a tenant?",
          yesNo,
        )}
      </div>
      <fieldset className="grid gap-3 border-t pt-3 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Owner-declared documents</legend>
        {relevantDocuments(category, purpose, f).map((key) =>
          field("doc_" + key, documentLabels[key], documentationAnswers),
        )}
      </fieldset>
    </section>
  );
}
