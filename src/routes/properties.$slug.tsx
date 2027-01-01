import { cn } from "@/lib/utils";
import { productionOrigin } from "@/lib/production-url";
import { Engagement, shared } from "@/components/property/Engagement";
import { TermsSummary } from "@/components/property/ListingTerms";
import { SaveHeart } from "@/components/public/Saved";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";
import {
  BedDouble,
  Building2,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MessageSquare,
  Navigation,
  Ruler,
  Share2,
} from "lucide-react";
import { PublicLayout } from "@/components/public/PublicLayout";
import { PropertyCard } from "@/components/public/PropertyCard";
import { PropertyPhotoPlaceholder } from "@/components/public/PropertyPhotoPlaceholder";
import {
  RepresentativePhotoLabel,
  isRepresentativePhoto,
} from "@/components/public/RepresentativePhotoLabel";
import { AmenityDisplay } from "@/components/property/AmenityDisplay";
import { ManagedVisitRequest } from "@/components/public/ManagedVisitRequest";
import { LeadForm, EnquiryDialog } from "@/components/public/LeadForms";
import { LeafletMap } from "@/components/map/LeafletMap";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { getPublicProperty } from "@/lib/public.functions";
import { formatPrice, purposeLabel } from "@/lib/format";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";
import { parsePhotoMetadata } from "@/lib/property-listing";

export const Route = createFileRoute("/properties/$slug")({
  loader: async ({ params }) => {
    const res = await getPublicProperty({ data: { slug: params.slug } });
    if (!res.property) throw notFound();
    return res;
  },
  head: ({ loaderData }) => {
    const p = loaderData?.property;
    if (!p)
      return {
        meta: [
          { title: "Property unavailable | Nimra Properties" },
          { name: "robots", content: "noindex" },
        ],
      };
    const title = `${p.title} — ${formatPrice(p.price, p.purpose, p.listing_terms)} | Nimra Properties`;
    const desc = (p.description ?? `${p.property_type} in ${p.locality}, ${p.city}`).slice(0, 155);
    return {
      links: [
        { rel: "canonical", href: productionOrigin + "/properties/" + encodeURIComponent(p.slug) },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "RealEstateListing",
            name: p.title,
            description: desc,
            url: productionOrigin + "/properties/" + encodeURIComponent(p.slug),
          }).replaceAll("<", "\\u003c"),
        },
      ],
      meta: [
        {
          property: "og:image",
          content:
            (!isRepresentativePhoto(p.photos[0]) ? p.photo_urls[0] : undefined) ??
            productionOrigin + "/favicon.png",
        },
        ...(p.slug.startsWith("demo-") ? [{ name: "robots", content: "noindex,nofollow" }] : []),
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  notFoundComponent: () => (
    <PublicLayout>
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-2xl font-semibold text-primary">Property not available</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This listing may have been sold, rented or removed.
        </p>
        <Button asChild className="mt-6">
          <Link to="/properties">Browse properties</Link>
        </Button>
      </div>
    </PublicLayout>
  ),
  component: PropertyDetail,
});

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-2 border-b py-2 text-sm last:border-b-0">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-medium text-foreground">{v || "—"}</span>
    </div>
  );
}

function PropertyDetail() {
  const { property: p, similar, walkthrough } = Route.useLoaderData();
  const [idx, setIdx] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [galleryApi, setGalleryApi] =
    useState<Parameters<NonNullable<ComponentProps<typeof Carousel>["setApi"]>>[0]>();
  const photos = p!.photo_urls;
  const n = photos.length;
  const prop = p!;
  const demo = prop.slug.startsWith("demo-");
  const photoMetadata = parsePhotoMetadata(prop.photo_metadata, prop.photos);
  const CategoryDetailIcon =
    prop.category === "plot" ? Ruler : prop.category === "commercial" ? Building2 : BedDouble;

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: prop.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
      shared(prop.id);
    } catch {
      /* cancelled */
    }
  }

  const specs: [string, React.ReactNode][] = [
    ["Property Type", prop.property_type],
    ["Listing Type", purposeLabel(prop.purpose)],
    [propertyDetailFieldCopy(prop.category).label, prop.bhk],
    ["Project / Society", prop.project_name],
    ["Carpet Area", prop.carpet_area ? `${prop.carpet_area} sq.ft.` : null],

    ["Floor", prop.floor_number != null ? `${prop.floor_number}` : null],
    ["Total Floors", prop.total_floors],
    ["Facing", prop.facing],
    ["Parking", prop.parking],
    ["Age of Property", prop.property_age],
    ["Status", prop.possession_status],
    ["Furnishing", prop.furnishing],
  ];

  return (
    <PublicLayout>
      <div className="mx-auto max-w-7xl px-4 py-4">
        <nav className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link to="/" className="hover:text-primary">
            Home
          </Link>
          <ChevronRight className="h-3 w-3" />
          <Link to="/properties" className="hover:text-primary">
            Properties
          </Link>
          <ChevronRight className="h-3 w-3" />
          <span className="truncate text-foreground">{prop.title}</span>
        </nav>

        {/* Gallery */}
        <div
          className={cn(
            "grid gap-2",
            n > 1 && "md:grid-cols-[1.5fr_1fr] md:h-[clamp(20rem,39vw,33rem)]",
          )}
        >
          {n > 0 ? (
            <Carousel
              key={prop.slug}
              aria-label="Property photos"
              setApi={setGalleryApi}
              opts={{ breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } } }}
              className={cn(
                "min-w-0 overflow-hidden rounded-xl",
                n > 1 && "md:h-full md:[&>div:first-child]:h-full",
              )}
            >
              <CarouselContent className={n > 1 ? "md:h-full" : ""}>
                {photos.map((photo, position) => (
                  <CarouselItem key={photo}>
                    <button
                      type="button"
                      className={cn(
                        "relative block aspect-[16/10] w-full overflow-hidden bg-secondary",
                        n > 1 && "md:h-full md:aspect-auto",
                      )}
                      aria-label={`Open ${isRepresentativePhoto(prop.photos[position]) ? "representative image" : "photo"} ${position + 1} of ${n}`}
                      onClick={() => {
                        setIdx(position);
                        setLightbox(true);
                      }}
                    >
                      <img
                        src={photo}
                        alt={
                          isRepresentativePhoto(prop.photos[position])
                            ? `Representative image, not an actual photograph of ${prop.title}`
                            : `${prop.title} photo ${position + 1}`
                        }
                        loading={position ? "lazy" : "eager"}
                        className="h-full w-full object-cover"
                      />
                      <RepresentativePhotoLabel
                        path={prop.photos[position]}
                        className="left-auto right-3 bottom-3"
                      />
                      {photoMetadata[position]?.category &&
                        !isRepresentativePhoto(prop.photos[position]) && (
                          <span className="absolute bottom-3 left-3 rounded-full bg-primary-deep px-3 py-1 text-xs text-primary-foreground">
                            {photoMetadata[position]?.category}
                          </span>
                        )}
                    </button>
                  </CarouselItem>
                ))}
              </CarouselContent>
              {n > 1 && (
                <>
                  <CarouselPrevious className="left-3 size-10" />
                  <CarouselNext className="right-3 size-10" />
                </>
              )}
            </Carousel>
          ) : (
            <div className="aspect-[16/10] overflow-hidden rounded-xl">
              <PropertyPhotoPlaceholder property={prop} size="detail" />
            </div>
          )}
          {n > 1 && (
            <div
              className={cn(
                "hidden min-h-0 gap-2 md:grid",
                n >= 4 ? "grid-cols-2 grid-rows-2" : n === 3 ? "grid-rows-2" : "grid-rows-1",
              )}
            >
              {photos.slice(1, 5).map((src, i) => {
                const real = i + 1;
                const isLast = i === 3 && n > 5;
                return (
                  <button
                    key={src}
                    type="button"
                    aria-label={`View ${isRepresentativePhoto(prop.photos[real]) ? "representative image" : "photo"} ${real + 1}`}
                    onClick={() => {
                      setIdx(real);
                      galleryApi?.scrollTo(real);
                      if (isLast) setLightbox(true);
                    }}
                    className={cn(
                      "relative min-h-0 overflow-hidden rounded-xl",
                      n === 4 && i === 2 && "col-span-2",
                    )}
                  >
                    <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                    <RepresentativePhotoLabel path={prop.photos[real]} small />
                    {isLast && (
                      <span className="absolute inset-0 flex items-center justify-center bg-foreground/50 text-sm font-medium text-background">
                        +{n - 5} Photos
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {prop.photos.some(isRepresentativePhoto) && (
          <p className="mt-2 text-xs text-muted-foreground">
            Representative images are illustrative and do not show the actual property.
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold tracking-tight text-primary md:text-3xl">
              {prop.title}
            </h1>
            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin className="size-4 shrink-0" aria-hidden="true" /> {prop.locality}, {prop.city}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SaveHeart id={prop.id} />
            <Button
              variant="outline"
              size="icon"
              className="size-10 rounded-full"
              aria-label="Share property"
              onClick={share}
            >
              <Share2 className="size-4" aria-hidden="true" />
            </Button>
            {demo ? (
              <Button disabled>Sample · Visits unavailable</Button>
            ) : (
              <ManagedVisitRequest
                choices={[prop]}
                trigger={
                  <Button>
                    <CalendarCheck className="size-4" /> Request free guided visit
                  </Button>
                }
              />
            )}
          </div>
        </div>

        <div className="mt-3 grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0">
            <div className="mt-3 text-3xl font-bold text-primary">
              {formatPrice(prop.price, prop.purpose, prop.listing_terms)}
              {prop.price_negotiable && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">Negotiable</span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-foreground">
              {prop.bhk && prop.bhk !== "Not applicable" && (
                <span className="flex items-center gap-1.5">
                  <CategoryDetailIcon className="h-4 w-4 text-muted-foreground" />
                  {prop.bhk}
                </span>
              )}
              {prop.category !== "plot" &&
                [
                  ["Carpet", prop.carpet_area],
                  ["Built-up", prop.builtup_area],
                ].map(
                  ([label, n]) =>
                    n != null && (
                      <span key={label} className="flex items-center gap-1.5">
                        <Ruler className="h-4 w-4 text-muted-foreground" />
                        {label} {n} sq.ft.
                      </span>
                    ),
                )}
              <span className="flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-muted-foreground" />
                {prop.property_type}
              </span>
              {prop.possession_status && (
                <span className="flex items-center gap-1.5">
                  <CalendarCheck className="h-4 w-4 text-muted-foreground" />
                  {prop.possession_status}
                </span>
              )}
            </div>

            <details className="mt-4 text-sm text-muted-foreground">
              <summary className="w-fit cursor-pointer font-medium text-primary">
                How guided visits work
              </summary>
              <p className="mt-2 max-w-prose">
                Nimra coordinates access with the Owner and arranges the visit. Every guided visit
                and tour is free, at any distance. Your visit is booked when Nimra confirms the
                schedule.
              </p>
            </details>
            <Tabs defaultValue="overview" className="mt-6">
              <TabsList className="grid h-auto w-full grid-cols-4 gap-0 rounded-none border-b bg-transparent p-0 sm:flex sm:justify-start">
                {["overview", "amenities", "location", "similar"].map((t) => (
                  <TabsTrigger
                    key={t}
                    value={t}
                    className="min-h-11 min-w-0 rounded-none border-b-2 border-transparent px-1 py-2 text-xs capitalize sm:px-3 sm:text-sm data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
                  >
                    {t === "similar" ? (
                      <span aria-label="Similar properties">
                        Similar<span className="hidden sm:inline"> Properties</span>
                      </span>
                    ) : (
                      t
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="overview" className="mt-5 space-y-6">
                <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
                  <div className="rounded-xl border bg-card p-4">
                    <h2 className="mb-2 text-section-title">Property Details</h2>
                    {specs
                      .filter(([, v]) => v != null && v !== "")
                      .map(([k, v]) => (
                        <Row key={k} k={k} v={v} />
                      ))}
                  </div>
                  <div className="rounded-xl border bg-card p-4">
                    <h2 className="mb-3 text-section-title">Key Features</h2>
                    {walkthrough && (
                      <section className="my-5 space-y-2">
                        <h2 className="text-section-title">Property video walkthrough</h2>
                        <video
                          src={walkthrough}
                          aria-label="Property video walkthrough"
                          controls
                          playsInline
                          preload="none"
                          className="max-h-[32rem] w-full rounded-lg bg-black"
                        />
                      </section>
                    )}
                    <AmenityDisplay selected={prop.amenities} />
                  </div>
                </div>
                {prop.description && (
                  <div>
                    <h2 className="mb-2 text-section-title">Description</h2>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
                      {prop.description}
                    </p>
                  </div>
                )}
              </TabsContent>
              <TabsContent value="amenities" className="mt-5">
                <AmenityDisplay selected={prop.amenities} />
              </TabsContent>
              <TabsContent value="location" className="mt-5 space-y-3">
                <p className="text-sm">
                  {prop.locality}, {prop.city}
                </p>
                {prop.latitude != null && prop.longitude != null ? (
                  <div className="overflow-hidden rounded-xl border">
                    <LeafletMap
                      markers={[
                        { id: prop.id, lat: prop.latitude, lng: prop.longitude, label: prop.title },
                      ]}
                      className="h-80 w-full"
                    />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Exact map location will be shared on request.
                  </p>
                )}
              </TabsContent>
              <TabsContent value="similar" className="mt-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  {similar.map((s) => (
                    <PropertyCard key={s.id} p={s} />
                  ))}
                </div>
                {!similar.length && (
                  <p className="text-sm text-muted-foreground">No similar properties right now.</p>
                )}
              </TabsContent>
            </Tabs>
          </div>

          <aside className="space-y-4">
            <TermsSummary data={prop} publicOnly />
            <Engagement id={prop.id} publicPage />
            {prop.slug.startsWith("demo-") && (
              <p className="mb-3 rounded-xl bg-secondary p-4 font-semibold">
                Sample listing. Guided visits are unavailable.
              </p>
            )}
            <div id="interest-card" className="rounded-xl border bg-card p-5 shadow-card">
              <h2 className="text-section-title">I'm Interested</h2>
              <p className="mb-4 text-xs text-muted-foreground">
                Share your details and we'll get back to you shortly.
              </p>
              <LeadForm
                kind="interest"
                propertyId={prop.id}
                defaultMessage={`I am interested in ${prop.title}`}
              />
              <div className="mt-3 grid gap-2">
                <EnquiryDialog propertyId={prop.id} />
              </div>
            </div>
            {prop.landmarks.length > 0 && (
              <div className="rounded-xl border bg-card p-5">
                <h2 className="mb-3 text-section-title">Nearby Landmarks</h2>
                <ul className="space-y-2 text-sm">
                  {prop.landmarks.map((l) => (
                    <li key={l.name} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <Navigation className="h-3.5 w-3.5 text-muted-foreground" />
                        {l.name}
                      </span>
                      <span className="text-muted-foreground">{l.distance}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>

      <Dialog open={lightbox} onOpenChange={setLightbox}>
        <DialogContent className="max-w-5xl p-2">
          <DialogTitle className="sr-only">Photos</DialogTitle>
          {n > 0 && (
            <div className="relative">
              <img
                src={photos[idx]}
                alt={
                  isRepresentativePhoto(prop.photos[idx])
                    ? "Representative image, not actual property"
                    : ""
                }
                className="max-h-[80vh] w-full rounded object-contain"
              />
              <RepresentativePhotoLabel path={prop.photos[idx]} className="top-2 bottom-auto" />
              <button
                onClick={() => setIdx((idx - 1 + n) % n)}
                className="absolute left-2 top-1/2 rounded-full bg-card/90 p-2"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                onClick={() => setIdx((idx + 1) % n)}
                className="absolute right-2 top-1/2 rounded-full bg-card/90 p-2"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
              <span className="absolute bottom-2 right-2 rounded bg-foreground/70 px-2 text-xs text-background">
                {idx + 1} / {n}
              </span>
            </div>
          )}
          <div className="flex gap-2 overflow-x-auto">
            {photos.map((src, i) => (
              <button
                key={src}
                onClick={() => setIdx(i)}
                className={`relative h-16 w-24 shrink-0 overflow-hidden rounded border-2 ${i === idx ? "border-primary" : "border-transparent"}`}
                aria-label={`View ${isRepresentativePhoto(prop.photos[i]) ? "representative image" : "photo"} ${i + 1}`}
              >
                <img src={src} alt="" className="h-full w-full object-cover" />
                <RepresentativePhotoLabel path={prop.photos[i]} small />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </PublicLayout>
  );
}
