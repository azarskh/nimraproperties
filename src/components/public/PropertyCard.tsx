import { SaveHeart } from "./Saved";
import { Link } from "@tanstack/react-router";
import { MapPin, Ruler, Armchair, CarFront, Building2 } from "lucide-react";
import { PropertyPhotoPlaceholder } from "./PropertyPhotoPlaceholder";
import { RepresentativePhotoLabel, isRepresentativePhoto } from "./RepresentativePhotoLabel";
import type { PublicProperty } from "@/lib/public.functions";
import { formatPrice, purposeLabel } from "@/lib/format";
import { readTerms } from "@/lib/listing-terms";
import { cn } from "@/lib/utils";

export function PropertyCard({
  p,
  compact,
  editorial,
}: {
  p: PublicProperty;
  compact?: boolean;
  editorial?: boolean;
}) {
  const img = p.photo_urls[0];
  const configuration = p.category === "residential" && p.bhk !== "Not applicable" ? p.bhk : null;
  const { values } = readTerms(p);
  const plotArea =
    values["plot_area"] && values["plot_unit"]
      ? `${values["plot_area"]} ${values["plot_unit"]}`
      : null;
  const details = (
    p.category === "plot"
      ? [["Plot area", plotArea]]
      : [
          [
            "Carpet area",
            p.carpet_area == null ? null : `${p.carpet_area.toLocaleString("en-IN")} sq. ft.`,
          ],
          [
            "Built-up area",
            p.builtup_area == null ? null : `${p.builtup_area.toLocaleString("en-IN")} sq. ft.`,
          ],
          ["Furnishing", p.furnishing],
          ["Parking", p.parking],
          ["Floor", p.floor_number == null ? null : String(p.floor_number)],
        ]
  ).filter(([, value]) => value);

  const detailIcons = {
    "Plot area": Ruler,
    "Carpet area": Ruler,
    "Built-up area": Ruler,
    Furnishing: Armchair,
    Parking: CarFront,
    Floor: Building2,
  };
  const type = [
    configuration && !p.property_type.toLowerCase().includes(configuration.toLowerCase())
      ? configuration
      : null,
    p.property_type,
    purposeLabel(p.purpose),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="relative min-w-0" data-public-reveal="card">
      <div className="absolute top-2 right-2 z-10">
        <SaveHeart id={p.id} />
      </div>
      <Link
        to="/properties/$slug"
        params={{ slug: p.slug }}
        className={cn(
          "group flex h-full overflow-hidden rounded-xl border bg-card shadow-card motion-safe:transition-shadow hover:shadow-md focus-visible:shadow-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary active:bg-secondary",
          compact ? "flex-row items-start p-2.5 sm:gap-2" : "flex-col",
        )}
      >
        <div
          className={cn(
            "relative shrink-0 overflow-hidden bg-secondary",
            compact
              ? "aspect-square w-[29%] max-w-32 rounded-lg sm:aspect-[5/4] sm:w-[29%] sm:max-w-44"
              : "aspect-[1.55] w-full",
          )}
        >
          {img ? (
            <img
              src={img}
              alt={
                isRepresentativePhoto(p.photos[0])
                  ? "Representative image, not an actual photo of " + p.title
                  : p.title
              }
              loading="lazy"
              className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.035] motion-safe:group-focus-visible:scale-[1.035]"
            />
          ) : (
            <PropertyPhotoPlaceholder property={p} size={compact ? "compact" : "card"} />
          )}
          {img && <RepresentativePhotoLabel path={p.photos[0]} small={Boolean(compact)} />}
          {p.slug.startsWith("demo-") && (
            <span className="absolute bottom-2 left-2 rounded-md bg-primary px-2 py-1 text-xs font-semibold text-white">
              Sample · Unavailable
            </span>
          )}
          {p.featured && (
            <span className="absolute left-3 top-3 rounded-full bg-gold-soft px-2.5 py-1 text-xs font-medium text-gold-foreground">
              Featured
            </span>
          )}
        </div>
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-1 p-3",
            compact && "py-0 pl-2 pr-10 sm:pl-2",
          )}
        >
          <h3 className="break-words text-sm font-semibold leading-tight text-primary md:text-base">
            {p.title}
          </h3>
          <div className="flex items-start gap-1 text-sm text-muted-foreground">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{[p.locality, p.city].filter(Boolean).join(", ")}</span>
          </div>
          <p className="my-1 text-lg font-semibold text-primary">
            {formatPrice(p.price, p.purpose, p.listing_terms)}
          </p>
          {!editorial && <p className="text-sm text-muted-foreground">{type}</p>}
          {!editorial && details.length > 0 && (
            <dl
              className={cn(
                "mt-2 grid gap-x-3 gap-y-2 text-xs",
                compact ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-2",
              )}
            >
              {details.slice(0, compact ? 5 : 4).map(([label, value]) => {
                const Icon = detailIcons[label as keyof typeof detailIcons];
                return (
                  <div
                    key={label}
                    className="flex min-w-0 flex-wrap items-baseline gap-x-1 break-words"
                  >
                    <dt className="inline-flex items-center gap-1 text-muted-foreground">
                      {Icon && <Icon className="size-3 shrink-0" aria-hidden="true" />}
                      {label}
                    </dt>
                    <dd className="font-medium">{value}</dd>
                  </div>
                );
              })}
            </dl>
          )}
          {!editorial && !p.slug.startsWith("demo-") && p.possession_status && (
            <p className="text-xs text-muted-foreground">{p.possession_status}</p>
          )}
        </div>
      </Link>
    </div>
  );
}

export function PropertyCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="aspect-[16/10] animate-pulse bg-secondary" />
      <div className="space-y-2 p-4">
        <div className="h-5 w-24 animate-pulse rounded bg-secondary" />
        <div className="h-4 w-40 animate-pulse rounded bg-secondary" />
        <div className="h-3 w-32 animate-pulse rounded bg-secondary" />
      </div>
    </div>
  );
}
