import { useId } from "react";
import { BHK_OPTIONS } from "@/lib/constants";
import { discoveryType, discoveryTypes, isDiscoveryType } from "@/lib/property-discovery";

export type ListingChoice = {
  category: "residential" | "commercial" | "plot";
  property_type: string;
  bhk: string;
};

export function ListingTypeChoice({
  value,
  onChange,
}: {
  value: ListingChoice;
  onChange: (next: ListingChoice) => void;
}) {
  const id = useId();
  const selected = discoveryType(value.category, value.property_type, value.bhk);
  const selectedType = value.property_type ? (selected ?? "legacy") : "";
  const large = selected === "3 BHK & above";
  const configuration = large || selected === "Independent House";
  const exact = large
    ? BHK_OPTIONS.filter((item) => /^[3-9]/.test(item))
    : BHK_OPTIONS.filter((item) => item !== "Not applicable");
  const fallback = large ? "3 BHK & above" : "";
  return (
    <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-medium" htmlFor={id}>
        Property type
        <select
          id={id}
          value={selectedType}
          required
          className="min-h-10 rounded-md border bg-background px-3"
          onChange={(event) => {
            const type = event.target.value;
            if (!isDiscoveryType(type)) return;
            if (type === "Plot/Land")
              return onChange({ category: "plot", property_type: "Plot", bhk: "" });
            if (type === "Commercial Property")
              return onChange({ category: "commercial", property_type: type, bhk: "" });
            if (type === "Independent House")
              return onChange({ category: "residential", property_type: type, bhk: "" });
            onChange({ category: "residential", property_type: "Apartment", bhk: type });
          }}
        >
          <option value="" disabled>
            Choose a property type
          </option>
          {selectedType === "legacy" && (
            <option value="legacy">Current: {value.property_type}</option>
          )}
          {discoveryTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </label>
      {configuration && (
        <label className="grid gap-1 text-sm font-medium">
          Exact configuration (optional)
          <select
            className="min-h-10 rounded-md border bg-background px-3"
            value={value.bhk || fallback}
            onChange={(event) => onChange({ ...value, bhk: event.target.value })}
          >
            <option value={fallback}>
              {large ? "3 BHK & above (exact size unknown)" : "Not specified"}
            </option>
            {[
              ...new Set([...exact, ...(value.bhk && value.bhk !== fallback ? [value.bhk] : [])]),
            ].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
