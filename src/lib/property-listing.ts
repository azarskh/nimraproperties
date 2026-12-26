import { AMENITY_CATEGORIES, PROPERTY_PHOTO_CATEGORIES, PROPERTY_TYPES_BY_CATEGORY } from "@/lib/constants";

export type PropertyCategory = keyof typeof PROPERTY_TYPES_BY_CATEGORY;
export type PhotoCategory = (typeof PROPERTY_PHOTO_CATEGORIES)[number];
export type PhotoMetadata = {
  path: string;
  category: PhotoCategory;
  position: number;
  is_cover: boolean;
};

export function propertyTypesFor(category: string): readonly string[] {
  return PROPERTY_TYPES_BY_CATEGORY[category as PropertyCategory] ?? PROPERTY_TYPES_BY_CATEGORY.residential;
}

export function amenitiesByCategory(selected: readonly string[]) {
  return AMENITY_CATEGORIES.map((group) => ({
    ...group,
    selected: group.items.filter((item) => selected.includes(item)),
  })).filter((group) => group.selected.length > 0);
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
    return { path, category, position, is_cover: item?.is_cover === true || position === 0 };
  });
}
