import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { AMENITY_CATEGORIES } from "@/lib/constants";

export function AmenitySelector({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  function toggle(item: string) {
    if (value.includes(item)) return onChange(value.filter((x) => x !== item));
    const furnishing = ["Furnished", "Semi-Furnished", "Unfurnished"];
    const parking = AMENITY_CATEGORIES.find((g) => g.label === "Parking")!
      .items as readonly string[];
    const keep = value.filter(
      (x) =>
        !(furnishing.includes(item) && furnishing.includes(x)) &&
        !(
          parking.includes(item) &&
          parking.includes(x) &&
          [item, x].includes("No Parking Available")
        ),
    );
    onChange([...keep, item]);
  }

  return (
    <div className="rounded-lg border px-4 md:col-span-2">
      <Accordion type="multiple" className="w-full">
        {AMENITY_CATEGORIES.map((group) => {
          const count = group.items.filter((item) => value.includes(item)).length;
          return (
            <AccordionItem key={group.label} value={group.label}>
              <AccordionTrigger>
                <span className="flex items-center gap-2">
                  {group.label}
                  {count > 0 && (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{count}</span>
                  )}
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <label key={item} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={value.includes(item)}
                        onCheckedChange={() => toggle(item)}
                      />
                      {item}
                    </label>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </div>
  );
}
