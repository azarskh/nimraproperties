import { productionOrigin } from "@/lib/production-url";
import { useSaved } from "@/components/public/saved-context";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { z } from "zod";
import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Heart,
  Map as MapIcon,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { PublicLayout, EmptyState } from "@/components/public/PublicLayout";
import { PropertyCard, PropertyCardSkeleton } from "@/components/public/PropertyCard";
import { isRepresentativePhoto } from "@/components/public/RepresentativePhotoLabel";
import {
  hasMapCoordinates,
  visiblePropertiesForView,
  type MapBounds,
} from "@/lib/property-map-results";
import { LeafletMap } from "@/components/map/LeafletMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { listPublicProperties } from "@/lib/public.functions";
import {
  AMENITY_CATEGORIES,
  BHK_OPTIONS,
  CATEGORIES,
  FURNISHING_OPTIONS,
  PROPERTY_TYPES,
  PROPERTY_TYPES_BY_CATEGORY,
} from "@/lib/constants";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

const searchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  purpose: z.enum(["sell", "rent", "lease"]).optional().catch(undefined),
  cat: z
    .array(z.enum(["residential", "commercial", "plot"]))
    .optional()
    .catch(undefined),
  type: z.array(z.string()).optional().catch(undefined),
  bhk: z.array(z.string()).optional().catch(undefined),
  furnishing: z.string().max(40).optional().catch(undefined),
  availableBy: z.string().date().optional().catch(undefined),
  amenities: z.array(z.string().max(60)).max(50).optional().catch(undefined),
  vastuAligned: z.boolean().optional().catch(undefined),
  petsAllowed: z.boolean().optional().catch(undefined),
  min: z.number().optional().catch(undefined),
  max: z.number().optional().catch(undefined),
  amin: z.number().optional().catch(undefined),
  amax: z.number().optional().catch(undefined),
  sort: z.enum(["newest", "price_asc", "price_desc", "popular"]).optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
  view: z.enum(["grid", "list", "map"]).optional().catch(undefined),
});
type S = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/properties/")({
  validateSearch: searchSchema,
  head: () => ({
    links: [{ rel: "canonical", href: productionOrigin + "/properties" }],
    meta: [
      { title: "Properties in Pune — Buy, Rent & Lease | Nimra Properties" },
      {
        name: "description",
        content:
          "Explore verified properties for buying, renting and investment across Pune. Filter by location, type, BHK, budget and area.",
      },
      { property: "og:title", content: "Properties in Pune | Nimra Properties" },
      {
        property: "og:description",
        content: "Explore verified properties for buying, renting and investment across Pune.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PropertiesPage,
});

const BHKS = BHK_OPTIONS.filter((option) => option !== "Not applicable");
const PAGE_SIZE = 12;

function toggle<T>(arr: T[] | undefined, v: T): T[] | undefined {
  const a = arr ?? [];
  const n = a.includes(v) ? a.filter((x) => x !== v) : [...a, v];
  return n.length ? n : undefined;
}

function Filters({
  draft,
  setDraft,
  onApply,
  onClear,
}: {
  draft: S;
  setDraft: (s: S) => void;
  onApply: () => void;
  onClear: () => void;
}) {
  const furnishingId = useId();
  const num = (v: string) => (v === "" ? undefined : Math.max(0, Number(v)));
  const availableTypes = draft.cat?.length
    ? draft.cat.flatMap((category) => [...PROPERTY_TYPES_BY_CATEGORY[category]])
    : PROPERTY_TYPES;
  const showConfiguration = !draft.cat?.length || draft.cat.includes("residential");
  const showFurnishing = !draft.cat?.length || draft.cat.some((category) => category !== "plot");
  const selectedCount =
    [
      draft.q,
      draft.purpose,
      draft.min,
      draft.max,
      draft.amin,
      draft.amax,
      draft.vastuAligned || undefined,
      draft.petsAllowed || undefined,
      draft.furnishing,
      draft.availableBy,
    ].filter((value) => value != null && value !== "").length +
    (draft.cat?.length ?? 0) +
    (draft.type?.length ?? 0) +
    (draft.bhk?.length ?? 0) +
    (draft.amenities?.length ?? 0);
  function chooseCategory(category: (typeof CATEGORIES)[number]["value"]) {
    const next = toggle(draft.cat, category);
    const allowed = next?.length
      ? next.flatMap((value) => [...PROPERTY_TYPES_BY_CATEGORY[value]])
      : PROPERTY_TYPES;
    const allowedTypes = new Set<string>(allowed);
    setDraft({
      ...draft,
      cat: next,
      type: draft.type?.filter((value) => allowedTypes.has(value)),
      bhk: next?.length && !next.includes("residential") ? undefined : draft.bhk,
      furnishing: next?.length === 1 && next[0] === "plot" ? undefined : draft.furnishing,
    });
  }
  return (
    <div className="space-y-5 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-primary">
          Filters{" "}
          {selectedCount > 0 && (
            <span className="text-sm text-gold">({selectedCount} selected)</span>
          )}
        </h2>
        <button onClick={onClear} className="text-xs text-muted-foreground hover:text-primary">
          Clear All
        </button>
      </div>
      <section>
        <h3 className="mb-2 font-medium">Location</h3>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            aria-label="Search locality or society"
            placeholder="Locality or society"
            value={draft.q ?? ""}
            maxLength={100}
            onChange={(e) => setDraft({ ...draft, q: e.target.value || undefined })}
          />
        </div>
      </section>
      <section>
        <h3 className="mb-2 font-medium">Buy / Rent / Lease</h3>
        <div className="grid grid-cols-3 gap-2">
          {(["sell", "rent", "lease"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setDraft({ ...draft, purpose: draft.purpose === p ? undefined : p })}
              className={cn(
                "rounded-full border py-1.5",
                draft.purpose === p
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-secondary",
              )}
            >
              {p === "sell" ? "Buy" : p === "rent" ? "Rent" : "Lease"}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3 className="mb-2 font-medium">Property Category</h3>
        {CATEGORIES.map((c) => (
          <label key={c.value} className="flex items-center gap-2 py-1">
            <Checkbox
              checked={draft.cat?.includes(c.value) ?? false}
              onCheckedChange={() => chooseCategory(c.value)}
            />
            {c.label}
          </label>
        ))}
      </section>
      <details open={!!draft.type?.length || undefined} className="group rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">
          Property Type{" "}
          <span className="text-xs text-muted-foreground">({availableTypes.length} options)</span>
        </summary>
        <div className="mt-2 max-h-52 overflow-y-auto">
          {availableTypes.map((t) => (
            <label key={t} className="flex items-center gap-2 py-1">
              <Checkbox
                checked={draft.type?.includes(t) ?? false}
                onCheckedChange={() => setDraft({ ...draft, type: toggle(draft.type, t) })}
              />
              {t}
            </label>
          ))}
        </div>
      </details>
      {showConfiguration && (
        <details open={!!draft.bhk?.length || undefined} className="rounded-lg border p-3">
          <summary className="cursor-pointer font-medium">Home configuration</summary>
          <div className="mt-2">
            {BHKS.map((b) => (
              <label key={b} className="flex items-center gap-2 py-1">
                <Checkbox
                  checked={draft.bhk?.includes(b) ?? false}
                  onCheckedChange={() => setDraft({ ...draft, bhk: toggle(draft.bhk, b) })}
                />
                {b}
              </label>
            ))}
          </div>
        </details>
      )}
      <details
        open={draft.min != null || draft.max != null || undefined}
        className="rounded-lg border p-3"
      >
        <summary className="cursor-pointer font-medium">Budget (₹)</summary>
        <div className="mt-2">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={0}
              placeholder="Min"
              value={draft.min ?? ""}
              onChange={(e) => setDraft({ ...draft, min: num(e.target.value) })}
            />
            <span className="text-muted-foreground">to</span>
            <Input
              type="number"
              min={0}
              placeholder="Max"
              value={draft.max ?? ""}
              onChange={(e) => setDraft({ ...draft, max: num(e.target.value) })}
            />
          </div>
          {(draft.min || draft.max) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {draft.min ? formatPrice(draft.min) : "Any"} –{" "}
              {draft.max ? formatPrice(draft.max) : "Any"}
            </p>
          )}
        </div>
      </details>
      <details
        open={draft.amin != null || draft.amax != null || undefined}
        className="rounded-lg border p-3"
      >
        <summary className="cursor-pointer font-medium">Area (sq.ft.)</summary>
        <div className="mt-2">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={0}
              placeholder="Min"
              value={draft.amin ?? ""}
              onChange={(e) => setDraft({ ...draft, amin: num(e.target.value) })}
            />
            <span className="text-muted-foreground">to</span>
            <Input
              type="number"
              min={0}
              placeholder="Max"
              value={draft.amax ?? ""}
              onChange={(e) => setDraft({ ...draft, amax: num(e.target.value) })}
            />
          </div>
        </div>
      </details>
      <details
        className="rounded-lg border p-3"
        open={!!(draft.furnishing || draft.availableBy) || undefined}
      >
        <summary className="cursor-pointer font-medium">Furnishing and availability</summary>
        <div className="mt-3 space-y-3">
          {showFurnishing && (
            <div className="space-y-1">
              <label htmlFor={furnishingId}>Furnishing</label>
              <Select
                value={draft.furnishing ?? "any"}
                onValueChange={(value) =>
                  setDraft({ ...draft, furnishing: value === "any" ? undefined : value })
                }
              >
                <SelectTrigger id={furnishingId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any furnishing</SelectItem>
                  {FURNISHING_OPTIONS.map((item) => (
                    <SelectItem value={item} key={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <label className="block space-y-1">
            <span>Available by</span>
            <Input
              type="date"
              value={draft.availableBy ?? ""}
              onChange={(event) =>
                setDraft({ ...draft, availableBy: event.target.value || undefined })
              }
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Date filters include listings with a stated availability date.
          </p>
        </div>
      </details>
      <details className="rounded-lg border p-3" open={!!draft.amenities?.length || undefined}>
        <summary className="cursor-pointer font-medium">Amenities</summary>
        <div className="mt-3 space-y-2">
          {AMENITY_CATEGORIES.map(({ label, items }) => (
            <details key={label}>
              <summary className="min-h-8 cursor-pointer py-1">{label}</summary>
              {items.map((item) => (
                <label key={item} className="flex min-h-8 items-center gap-2">
                  <Checkbox
                    checked={draft.amenities?.includes(item) ?? false}
                    onCheckedChange={() =>
                      setDraft({ ...draft, amenities: toggle(draft.amenities, item) })
                    }
                  />
                  {item}
                </label>
              ))}
            </details>
          ))}
        </div>
      </details>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">
          Property features and rental conditions
        </summary>
        <div className="mt-3 space-y-3 text-sm">
          <label className="flex items-center gap-2">
            <Checkbox
              checked={Boolean(draft.vastuAligned)}
              onCheckedChange={(checked) =>
                setDraft({ ...draft, vastuAligned: checked === true || undefined })
              }
            />
            Vastu aligned (owner declared)
          </label>
          {draft.purpose !== "sell" && (
            <label className="flex items-center gap-2">
              <Checkbox
                checked={Boolean(draft.petsAllowed)}
                onCheckedChange={(checked) =>
                  setDraft({ ...draft, petsAllowed: checked === true || undefined })
                }
              />
              Pets allowed
            </label>
          )}
        </div>
      </details>
      <Button className="w-full" onClick={onApply}>
        Apply Filters
      </Button>
    </div>
  );
}

function PropertiesPage() {
  const { ids } = useSaved();
  const s = Route.useSearch();
  const navigate = useNavigate({ from: "/properties/" });
  const [draft, setDraft] = useState<S>(s);
  const [sheet, setSheet] = useState(false);
  useEffect(() => setDraft(s), [s]);

  const [bounds, setBounds] = useState<MapBounds>();
  const page = s.page ?? 1;
  const view = s.view ?? "grid";
  useEffect(() => {
    if (view !== "map") setBounds(undefined);
  }, [view]);
  const hasActiveFilters = Boolean(
    s.q ||
    s.purpose ||
    s.cat?.length ||
    s.type?.length ||
    s.bhk?.length ||
    s.furnishing ||
    s.availableBy ||
    s.amenities?.length ||
    s.vastuAligned ||
    s.petsAllowed ||
    s.min != null ||
    s.max != null ||
    s.amin != null ||
    s.amax != null,
  );
  const { data, isLoading } = useQuery({
    queryKey: ["properties", s],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const filters = {
        q: s.q,
        purpose: s.purpose,
        categories: s.cat,
        types: s.type,
        bhk: s.bhk,
        furnishing: s.furnishing,
        availableBy: s.availableBy,
        amenities: s.amenities,
        vastuAligned: s.vastuAligned,
        petsAllowed: s.purpose === "sell" ? undefined : s.petsAllowed,
        minPrice: s.min,
        maxPrice: s.max,
        minArea: s.amin,
        maxArea: s.amax,
        sort: s.sort,
        page: view === "map" ? 1 : page,
        pageSize: view === "map" ? 100 : PAGE_SIZE,
      };
      const result = await listPublicProperties({ data: filters });
      if (view === "map" && !result.error) {
        for (let next = 2; next <= Math.ceil(result.total / 100); next++) {
          const extra = await listPublicProperties({ data: { ...filters, page: next } });
          if (extra.error) throw Error(extra.error);
          result.items.push(...extra.items);
        }
      }
      return result;
    },
  });
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const update = (patch: Partial<S>) => navigate({ search: (prev) => ({ ...prev, ...patch }) });
  const applied: { label: string; remove: Partial<S> }[] = [];
  if (s.q) applied.push({ label: s.q, remove: { q: undefined } });
  if (s.purpose)
    applied.push({
      label: s.purpose === "sell" ? "Buy" : s.purpose === "rent" ? "Rent" : "Lease",
      remove: { purpose: undefined },
    });
  for (const [key, values] of [
    ["cat", s.cat],
    ["type", s.type],
    ["bhk", s.bhk],
    ["amenities", s.amenities],
  ] as const) {
    for (const value of values ?? []) {
      applied.push({
        label:
          value === "plot"
            ? "Plot & land"
            : value.replace(/^./, (initial) => initial.toUpperCase()),
        remove: { [key]: values?.filter((item) => item !== value) },
      });
    }
  }
  if (s.min != null || s.max != null)
    applied.push({ label: "Price range", remove: { min: undefined, max: undefined } });
  if (s.amin != null || s.amax != null)
    applied.push({ label: "Area range", remove: { amin: undefined, amax: undefined } });
  if (s.furnishing) applied.push({ label: s.furnishing, remove: { furnishing: undefined } });
  if (s.availableBy)
    applied.push({ label: "Available by " + s.availableBy, remove: { availableBy: undefined } });
  if (s.vastuAligned)
    applied.push({ label: "Owner-declared Vastu", remove: { vastuAligned: undefined } });
  if (s.petsAllowed && s.purpose !== "sell")
    applied.push({ label: "Pets allowed", remove: { petsAllowed: undefined } });
  const apply = () => {
    navigate({ search: { ...draft, page: undefined, view: s.view, sort: s.sort } });
    setSheet(false);
  };
  const clear = () => {
    setBounds(undefined);
    navigate({ search: {} });
    setSheet(false);
  };

  const matching = data?.items ?? [];
  const visibleMapItems = visiblePropertiesForView(matching, "map", bounds);
  const unmappedCount = matching.filter((p) => !hasMapCoordinates(p)).length;
  const markers = matching.filter(hasMapCoordinates).map((p) => ({
    id: p.id,
    lat: p.latitude,
    lng: p.longitude,
    label: p.title,
    price: formatPrice(p.price, p.purpose, p.listing_terms),
    image: p.photo_urls[0] ?? "",
    representativeImage: isRepresentativePhoto(p.photos[0]),
    href: `/properties/${p.slug}`,
  }));

  return (
    <PublicLayout>
      <section className="mx-auto max-w-7xl px-4 pt-8 md:pt-10">
        <h1 className="text-3xl font-semibold tracking-tight text-primary md:text-4xl">
          Explore properties in Pune
        </h1>
      </section>

      <div className="mx-auto mt-6 grid max-w-7xl gap-6 px-4 lg:grid-cols-[270px_1fr]">
        <aside className="hidden h-fit rounded-xl border bg-card p-5 shadow-card lg:block">
          <Filters draft={draft} setDraft={setDraft} onApply={apply} onClear={clear} />
        </aside>
        <Sheet open={sheet} onOpenChange={setSheet}>
          <SheetContent side="left" className="w-[min(22rem,100vw)] overflow-y-auto bg-card">
            <SheetTitle className="sr-only">Filters</SheetTitle>
            <Filters draft={draft} setDraft={setDraft} onApply={apply} onClear={clear} />
          </SheetContent>
        </Sheet>

        <div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-lg font-semibold text-primary md:text-xl">
              {isLoading
                ? "Finding properties…"
                : data?.error
                  ? "Results unavailable"
                  : `${total} ${total === 1 ? "property" : "properties"}`}
            </h2>
            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              onClick={() => setSheet(true)}
            >
              <SlidersHorizontal className="h-4 w-4" /> Filters
            </Button>
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-muted-foreground sm:inline">Sort by:</span>
              <Select
                value={s.sort ?? "newest"}
                onValueChange={(v) => update({ sort: v as S["sort"], page: undefined })}
              >
                <SelectTrigger aria-label="Sort properties" className="h-10 w-40 bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Newest First</SelectItem>
                  <SelectItem value="price_asc">Price: Low to High</SelectItem>
                  <SelectItem value="price_desc">Price: High to Low</SelectItem>
                  <SelectItem value="popular">Most Interested</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Link
              to="/saved"
              className="inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm"
              aria-label={"Saved properties (" + ids.length + ")"}
            >
              <Heart className="size-4 text-destructive" />
              {ids.length}
            </Link>
            <div className="flex overflow-hidden rounded-md border bg-card">
              <button
                onClick={() => update({ view: undefined, page: undefined })}
                aria-pressed={view === "grid"}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-sm",
                  view === "grid" && "bg-primary text-primary-foreground",
                )}
              >
                <LayoutGrid className="h-4 w-4" /> Grid
              </button>
              <button
                type="button"
                onClick={() => update({ view: "list", page: undefined })}
                aria-pressed={view === "list"}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-sm",
                  view === "list" && "bg-primary text-primary-foreground",
                )}
              >
                <List className="size-4" /> List
              </button>
              <button
                onClick={() => update({ view: "map", page: undefined })}
                aria-pressed={view === "map"}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-sm",
                  view === "map" && "bg-primary text-primary-foreground",
                )}
              >
                <MapIcon className="h-4 w-4" /> Map
              </button>
            </div>
          </div>
          {applied.length > 0 && (
            <div
              aria-label="Applied property filters"
              className="mb-4 flex flex-wrap items-center gap-2 text-sm"
            >
              {applied.map(({ label, remove }, index) => (
                <button
                  key={`${label}-${index}`}
                  type="button"
                  aria-label={`Remove ${label} filter`}
                  onClick={() => void update({ ...remove, page: undefined })}
                  className="max-w-full break-words rounded-full bg-accent px-3 py-1.5 text-primary"
                >
                  {label} ×
                </button>
              ))}
              <button type="button" onClick={clear} className="min-h-9 px-2 text-primary underline">
                Clear all
              </button>
            </div>
          )}

          {view === "map" ? (
            <div className="space-y-4">
              {data?.error && (
                <p role="alert" className="text-sm text-destructive">
                  {data.error}. Please try again.
                </p>
              )}
              {markers.length > 0 ? (
                <div className="overflow-hidden rounded-xl border">
                  <LeafletMap
                    markers={markers}
                    initialBounds={bounds}
                    zoom={11}
                    onBoundsChange={setBounds}
                    className="h-[520px] w-full"
                  />
                </div>
              ) : (
                !isLoading &&
                !data?.error && (
                  <div className="rounded-xl border bg-secondary p-5">
                    <h3 className="font-semibold text-primary">Map locations coming soon</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {" "}
                      {matching.length
                        ? "These properties are available to browse below. Their map positions have not been verified yet; Nimra can confirm the location when arranging a free visit."
                        : "There are no matching properties with verified map locations."}
                    </p>
                  </div>
                )
              )}
              {markers.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Approximate locations · Pan or zoom to update the map cards. Properties awaiting a
                  map location are always included below.
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {visibleMapItems.map((p) => (
                  <PropertyCard key={p.id} p={p} />
                ))}
              </div>
              {unmappedCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  {unmappedCount} properties don't have a map location yet and are not shown on the
                  map.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className={cn("grid gap-5", view === "grid" && "sm:grid-cols-2 xl:grid-cols-3")}>
                {isLoading &&
                  Array.from({ length: 6 }).map((_, i) => <PropertyCardSkeleton key={i} />)}
                {data?.items.map((p) => (
                  <PropertyCard key={p.id} p={p} compact={view === "list"} />
                ))}
              </div>
              {data?.error && (
                <p role="alert" className="text-sm text-destructive">
                  {data.error}. Please try again.
                </p>
              )}
              {!isLoading && !data?.error && !data?.items.length && (
                <EmptyState
                  title={
                    hasActiveFilters
                      ? "No properties match your filters"
                      : "New listings coming soon"
                  }
                  text={
                    hasActiveFilters
                      ? "Try widening your budget or clearing some filters."
                      : "We’re adding verified properties in Pune. Contact us and we’ll help you find one that suits you."
                  }
                >
                  {hasActiveFilters && (
                    <Button variant="outline" onClick={clear}>
                      Clear filters
                    </Button>
                  )}
                </EmptyState>
              )}
              {pages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={page <= 1}
                    onClick={() => update({ page: page - 1 })}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {Array.from({ length: pages })
                    .slice(0, 7)
                    .map((_, i) => (
                      <Button
                        key={i}
                        variant={page === i + 1 ? "default" : "ghost"}
                        size="icon"
                        onClick={() => update({ page: i + 1 })}
                      >
                        {i + 1}
                      </Button>
                    ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={page >= pages}
                    onClick={() => update({ page: page + 1 })}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
