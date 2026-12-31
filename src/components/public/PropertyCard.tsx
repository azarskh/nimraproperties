import { SaveHeart } from "./Saved";
import { Link } from "@tanstack/react-router";
import { ImageOff, MapPin } from "lucide-react";
import type { PublicProperty } from "@/lib/public.functions";
import { formatPrice } from "@/lib/format";
import { readTerms } from "@/lib/listing-terms";
import { cn } from "@/lib/utils";

const visitMoney = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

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
          ["Possession", p.possession_status],
        ]
  ).filter(([, value]) => value);

  return (
    <div className="relative">
      <div className="absolute top-2 right-2 z-10">
        <SaveHeart id={p.id} />
      </div>
      <Link
        to="/properties/$slug"
        params={{ slug: p.slug }}
        className={cn(
          "group flex h-full overflow-hidden rounded-xl border bg-card shadow-card transition-shadow hover:shadow-md",
          compact ? "flex-col sm:flex-row" : "flex-col",
        )}
      >
        <div
          className={cn(
            "relative shrink-0 overflow-hidden bg-secondary",
            compact ? "aspect-[16/10] w-full sm:aspect-auto sm:w-[36%]" : "aspect-[16/10] w-full",
          )}
        >
          {img ? (
            <img
              src={img}
              alt={p.title}
              loading="lazy"
              className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.035]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <ImageOff className="h-8 w-8" />
            </div>
          )}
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
        <div className={cn("flex min-w-0 flex-1 flex-col gap-1 p-4", compact && "sm:pr-16")}>
          <h3 className="break-words font-semibold text-primary">{p.title}</h3>
          <div className="flex items-start gap-1 text-sm text-muted-foreground">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{[p.locality, p.city].filter(Boolean).join(", ")}</span>
          </div>
          <p className="my-1 text-lg font-semibold text-primary">
            {formatPrice(p.price, p.purpose, p.listing_terms)}
          </p>
          {!editorial && (
            <p className="text-sm text-muted-foreground">
              {[configuration, p.property_type].filter(Boolean).join(" · ")}
            </p>
          )}
          {!editorial && details.length > 0 && (
            <dl
              className={cn(
                "mt-2 grid gap-x-3 gap-y-2 text-xs",
                compact ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-2",
              )}
            >
              {details.slice(0, compact ? 6 : 2).map(([label, value]) => (
                <div key={label} className="min-w-0 break-words">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {!editorial && p.visit_quote?.status === "priced" && p.visit_quote.fee_paise != null && (
            <p className="mt-2 text-xs text-muted-foreground">
              Guided visit:{" "}
              {p.visit_quote.fee_paise === 0
                ? "Free"
                : visitMoney.format(p.visit_quote.fee_paise / 100)}
            </p>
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
