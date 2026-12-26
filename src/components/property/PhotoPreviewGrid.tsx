import { ArrowDown, ArrowUp, X } from "lucide-react";
import { PROPERTY_PHOTO_CATEGORIES } from "@/lib/constants";
import type { PhotoCategory } from "@/lib/property-listing";

export type PhotoPreviewItem = {
  id: string;
  name: string;
  src: string;
  category: PhotoCategory;
};

export function PhotoPreviewGrid({
  photos,
  onCategoryChange,
  onRemove,
  onMove,
  onReplace,
  onCover,
}: {
  photos: PhotoPreviewItem[];
  onCategoryChange: (id: string, category: PhotoCategory) => void;
  onRemove?: (id: string) => void;
  onReplace?: (id: string, file: File) => void;
  onCover?: (id: string) => void;
  onMove?: (id: string, direction: -1 | 1) => void;
}) {
  if (!photos.length) return null;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Property photo previews">
      {photos.map((photo, index) => (
        <li key={photo.id} className="overflow-hidden rounded-lg border bg-background">
          <div className="relative aspect-[4/3] bg-secondary">
            <img
              src={photo.src || undefined}
              alt={`Preview of ${photo.name}`}
              className="h-full w-full object-cover"
            />
            {index === 0 && (
              <span className="absolute left-2 top-2 rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">
                Cover photo
              </span>
            )}
            {onMove && (
              <div className="absolute bottom-2 right-2 flex gap-1">
                <button
                  type="button"
                  aria-label={`Move ${photo.name} earlier`}
                  disabled={index === 0}
                  className="rounded-full bg-background/95 p-2 text-foreground shadow disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onMove(photo.id, -1)}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${photo.name} later`}
                  disabled={index === photos.length - 1}
                  className="rounded-full bg-background/95 p-2 text-foreground shadow disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onMove(photo.id, 1)}
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
            {onRemove && (
              <button
                type="button"
                aria-label={`Remove ${photo.name}`}
                className="absolute right-2 top-2 rounded-full bg-background/95 p-2 text-foreground shadow hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onRemove(photo.id)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="space-y-1.5 p-3">
            {onCover && index > 0 && (
              <button type="button" className="text-sm underline" onClick={() => onCover(photo.id)}>
                Make cover
              </button>
            )}
            {onReplace && (
              <label className="block cursor-pointer text-sm underline focus-within:ring-2">
                Replace photo
                <input
                  className="sr-only"
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onReplace(photo.id, file);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            <p className="truncate text-xs text-muted-foreground" title={photo.name}>
              {photo.name}
            </p>
            <label className="block text-xs font-medium">
              Photo category
              <select
                value={photo.category}
                onChange={(event) =>
                  onCategoryChange(photo.id, event.target.value as PhotoCategory)
                }
                className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm"
              >
                {PROPERTY_PHOTO_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </li>
      ))}
    </ul>
  );
}
