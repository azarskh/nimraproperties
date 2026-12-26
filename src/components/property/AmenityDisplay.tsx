import { Building2, Car, Droplets, House, Leaf, ShieldCheck, Users } from "lucide-react";
import { amenitiesByCategory } from "@/lib/property-listing";

const ICONS = {
  Parking: Car,
  "Water Supply": Droplets,
  "Building & Society Facilities": ShieldCheck,
  "Recreation & Family": Users,
  "Property Features": House,
  "Other Facilities": Leaf,
} as const;

export function AmenityDisplay({ selected }: { selected: readonly string[] }) {
  const groups = amenitiesByCategory(selected);
  if (!groups.length) return <p className="text-sm text-muted-foreground">No amenities listed.</p>;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {groups.map((group) => {
        const Icon = ICONS[group.label as keyof typeof ICONS] ?? Building2;
        return (
          <section key={group.label} className="rounded-lg border bg-card p-4">
            <h3 className="flex items-center gap-2 font-medium text-primary">
              <Icon className="h-4 w-4" aria-hidden="true" /> {group.label}
            </h3>
            <ul className="mt-3 grid gap-2 text-sm">
              {group.selected.map((item) => <li key={item} className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-gold" aria-hidden="true" />{item}</li>)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
