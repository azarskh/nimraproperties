import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import {
  amenityAliases,
  discoveryAmenities,
  gatedSecurityChoices,
  interiorFeatures,
  waterSupplyChoices,
} from "@/lib/property-discovery";

type Choice = { tag: string; label: string };
function Facility({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly Choice[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const selected = choices.filter(({ tag }) => value.includes(tag));
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      <select
        className="min-h-10 rounded-md border bg-background px-3"
        value={selected.length === 1 ? selected[0]?.tag : ""}
        onChange={(event) => {
          const remaining = value.filter((item) => !choices.some(({ tag }) => tag === item));
          onChange(event.target.value ? [...remaining, event.target.value] : remaining);
        }}
      >
        <option value="">Not specified</option>
        {choices.map(({ tag, label: option }) => (
          <option key={tag} value={tag}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AmenitySelector({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const groups = [
    { label: "Inside the property", items: interiorFeatures },
    { label: "Amenities", items: discoveryAmenities },
  ];
  function options(item: string) {
    return Object.hasOwn(amenityAliases, item) ? (amenityAliases[item] ?? [item]) : [item];
  }
  const known = new Set([
    ...groups.flatMap(({ items }) => items.flatMap((item) => options(item))),
    ...[...waterSupplyChoices, ...gatedSecurityChoices].map(({ tag }) => tag),
  ]);
  const legacy = value.filter((item) => !known.has(item));

  return (
    <div className="space-y-3 rounded-lg border p-4 md:col-span-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <Facility
          label="Water supply"
          choices={waterSupplyChoices}
          value={value}
          onChange={onChange}
        />
        <Facility
          label="Gated security"
          choices={gatedSecurityChoices}
          value={value}
          onChange={onChange}
        />
      </div>
      <Accordion type="multiple" className="w-full">
        {groups.map((group) => (
          <AccordionItem key={group.label} value={group.label}>
            <AccordionTrigger>{group.label}</AccordionTrigger>
            <AccordionContent>
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                {group.items.map((item) => {
                  const checked = options(item).some((name) => value.includes(name));
                  return (
                    <label
                      key={item}
                      className="flex min-h-8 cursor-pointer items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          onChange(
                            checked
                              ? value.filter((x) => !options(item).includes(x))
                              : [...value, item],
                          )
                        }
                      />
                      {item}
                    </label>
                  );
                })}
              </div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      {legacy.length > 0 && (
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer">Previously recorded features</summary>
          <ul className="mt-2 flex flex-wrap gap-2">
            {legacy.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  className="min-h-9 rounded-md border px-2 hover:bg-secondary"
                  onClick={() => onChange(value.filter((entry) => entry !== item))}
                  aria-label={`Remove previously recorded ${item}`}
                >
                  {item} ×
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
