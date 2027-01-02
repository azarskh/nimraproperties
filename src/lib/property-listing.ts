import { discoveryAmenities } from "@/lib/property-discovery";
import {
  AMENITY_CATEGORIES,
  PROPERTY_PHOTO_CATEGORIES,
  PROPERTY_TYPES_BY_CATEGORY,
} from "@/lib/constants";

export type PropertyCategory = keyof typeof PROPERTY_TYPES_BY_CATEGORY;
export type PhotoCategory = (typeof PROPERTY_PHOTO_CATEGORIES)[number];
export type PhotoMetadata = {
  path: string;
  category: PhotoCategory;
  position: number;
  is_cover: boolean;
};

export function propertyTypesFor(category: string): readonly string[] {
  return (
    PROPERTY_TYPES_BY_CATEGORY[category as PropertyCategory] ??
    PROPERTY_TYPES_BY_CATEGORY.residential
  );
}

export function amenitiesByCategory(selected: readonly string[]) {
  const groups = AMENITY_CATEGORIES.map((group) => ({
    label: group.label as string,
    selected: group.items.filter((item) => selected.includes(item)) as string[],
  }));
  const known = new Set(groups.flatMap(({ selected: items }) => items));
  const additional = [...discoveryAmenities, "No Gated Security"].filter(
    (item) => selected.includes(item) && !known.has(item),
  );
  if (additional.length) groups.push({ label: "Amenities and facilities", selected: additional });
  return groups.filter((group) => group.selected.length > 0);
}

export function parsePhotoMetadata(value: unknown, paths: readonly string[]): PhotoMetadata[] {
  const raw = Array.isArray(value) ? value : [];
  const byPath = new Map<string, Partial<PhotoMetadata>>();
  for (const item of raw) {
    if (item && typeof item === "object" && "path" in item && typeof item.path === "string") {
      byPath.set(item.path, item as Partial<PhotoMetadata>);
    }
  }
  return paths.map((path, position) => {
    const item = byPath.get(path);
    const category = PROPERTY_PHOTO_CATEGORIES.includes(item?.category as PhotoCategory)
      ? (item?.category as PhotoCategory)
      : "Other";
    return { path, category, position, is_cover: position === 0 };
  });
}
