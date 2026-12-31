import { productionOrigin } from "@/lib/production-url";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  ArrowRight,
  Building2,
  House,
  KeyRound,
  LandPlot,
  LayoutGrid,
  Phone,
  Tag,
} from "lucide-react";
import { PublicLayout, EmptyState } from "@/components/public/PublicLayout";
import { PublicFaq } from "@/components/public/PublicFaq";
import { SearchBar } from "@/components/public/SearchBar";
import { ValuePillars } from "@/components/public/ValuePillars";
import { PropertyCard, PropertyCardSkeleton } from "@/components/public/PropertyCard";
import { WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import {
  listPublicProperties,
  listPublicServices,
  type PropertyFilters,
  type PublicProperty,
} from "@/lib/public.functions";
import { CONTACT, telHref, waHref } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";

export const Route = createFileRoute("/")({
  head: () => ({
    links: [{ rel: "canonical", href: productionOrigin + "/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "RealEstateAgent",
          name: "Nimra Properties",
          url: productionOrigin,
          areaServed: "Pune, Maharashtra, India",
          logo: productionOrigin + "/favicon.png",
        }),
      },
    ],
    meta: [
      { property: "og:url", content: productionOrigin },
      { property: "og:image", content: productionOrigin + "/favicon.png" },
      { title: "Nimra Properties — Find a property that feels right in Pune" },
      {
        name: "description",
        content:
          "Buy, rent or invest in verified properties across Pune with end-to-end support from Nimra Properties.",
      },
      { property: "og:title", content: "Nimra Properties — Find a property that feels right" },
      {
        property: "og:description",
        content: "Verified properties across Pune to buy, rent or lease.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const TABS: { label: string; icon: typeof House; f: PropertyFilters }[] = [
  { label: "All", icon: LayoutGrid, f: {} },
  { label: "Buy", icon: Tag, f: { purpose: "sell" } },
  { label: "Rent", icon: KeyRound, f: { purpose: "rent" } },
  { label: "Residential", icon: House, f: { categories: ["residential"] } },
  { label: "Commercial", icon: Building2, f: { categories: ["commercial"] } },
  { label: "Plots & Land", icon: LandPlot, f: { categories: ["plot"] } },
];

function ListingCarousel({ properties, label }: { properties: PublicProperty[]; label: string }) {
  return (
    <Carousel
      aria-label={label}
      opts={{
        align: "start",
        containScroll: "trimSnaps",
        breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
      }}
      className={cn("mt-5", properties.length > 1 && "pb-13")}
    >
      <CarouselContent>
        {properties.map((p) => (
          <CarouselItem
            key={p.id}
            className={cn(
              properties.length === 1
                ? "basis-full sm:basis-2/3 lg:basis-1/2"
                : "basis-[90%] sm:basis-1/2",
              properties.length >= 3 && "lg:basis-1/3",
              properties.length >= 4 && "xl:basis-1/4",
            )}
          >
            <PropertyCard p={p} editorial />
          </CarouselItem>
        ))}
      </CarouselContent>
      {properties.length > 1 && (
        <>
          <CarouselPrevious className="bottom-0 left-auto right-12 top-auto size-10 translate-y-0" />
          <CarouselNext className="bottom-0 right-0 top-auto size-10 translate-y-0" />
        </>
      )}
    </Carousel>
  );
}

function Index() {
  const { data: services } = useQuery({
    queryKey: ["public-owner-services"],
    queryFn: () => listPublicServices(),
  });
  const { data: featured } = useQuery({
    queryKey: ["home-featured-properties"],
    queryFn: () =>
      listPublicProperties({
        data: { featuredOnly: true, pageSize: 8, includeVisitQuotes: false },
      }),
  });
  const [tab, setTab] = useState(0);
  const { data, isLoading } = useQuery({
    queryKey: ["home-properties", tab],
    queryFn: () =>
      listPublicProperties({
        data: { ...TABS[tab]?.f, pageSize: 8, includeVisitQuotes: false, featuredOnly: false },
      }),
  });

  return (
    <PublicLayout>
      <section className="border-b bg-gold-soft/25 px-4 py-10 sm:py-14 lg:py-18">
        <div className="mx-auto max-w-6xl text-center">
          <h1 className="mx-auto max-w-[20ch] text-[clamp(2.4rem,6vw,5rem)] font-semibold leading-[1.04] tracking-[-0.045em] text-primary">
            Find a property that feels right.
          </h1>
          <p className="mx-auto mt-4 max-w-md text-muted-foreground sm:text-lg">
            Explore Pune homes, plots and commercial spaces. Nimra can arrange a guided visit when
            you find a match.
          </p>
          <div className="mt-7 text-left sm:mt-9">
            <SearchBar />
          </div>
        </div>
      </section>

      {!!featured?.items.length && (
        <section className="mx-auto mt-10 max-w-7xl px-4">
          <h2 className="text-2xl font-semibold tracking-tight text-primary md:text-3xl">
            Featured properties
          </h2>
          <ListingCarousel properties={featured.items} label="Featured properties" />
        </section>
      )}

      <section className="mx-auto mt-12 max-w-7xl px-4 md:mt-16">
        <div className="flex items-end justify-between">
          <h2 className="text-3xl font-semibold tracking-tight text-primary md:text-4xl">
            Properties in Pune
          </h2>
          <Link
            to="/properties"
            className="flex items-center gap-1 text-sm font-medium text-primary"
          >
            View All <span className="hidden sm:inline">Properties</span>{" "}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((t, i) => (
            <button
              key={t.label}
              onClick={() => setTab(i)}
              aria-pressed={i === tab}
              className={cn(
                "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm",
                i === tab
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-foreground hover:bg-secondary",
              )}
            >
              <t.icon className="size-4" aria-hidden="true" /> {t.label}
            </button>
          ))}
        </div>
        {isLoading && (
          <div
            aria-label="Loading properties"
            className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
          >
            {Array.from({ length: 4 }).map((_, i) => (
              <PropertyCardSkeleton key={i} />
            ))}
          </div>
        )}
        {!!data?.items.length && (
          <ListingCarousel key={tab} properties={data.items} label="Properties in Pune" />
        )}
        {data?.error && (
          <p className="mt-5 text-sm text-destructive" role="alert">
            {data.error}. Please try again.
          </p>
        )}
        {!isLoading && !data?.error && !data?.items.length && (
          <EmptyState
            title="New listings coming soon"
            text="We're adding verified properties. Call or WhatsApp us and we'll share options that match your needs."
          >
            <div className="flex justify-center gap-2">
              <Button asChild variant="outline">
                <a href={telHref(CONTACT.callPhone)}>
                  <Phone className="h-4 w-4" /> Call us
                </a>
              </Button>
              <Button asChild variant="outline">
                <a href={waHref(CONTACT.whatsappPhone)} target="_blank" rel="noreferrer">
                  <WhatsAppIcon className="h-4 w-4 text-whatsapp" /> WhatsApp
                </a>
              </Button>
            </div>
          </EmptyState>
        )}
      </section>
      <section id="services" className="mx-auto mt-12 max-w-7xl scroll-mt-24 px-4 md:mt-16">
        <h2 className="text-2xl font-semibold tracking-tight text-primary md:text-3xl">
          Property services
        </h2>
        {services?.items.length ? (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {services.items.map(({ code, title }) => (
              <li
                key={code}
                className="flex items-center gap-3 rounded-xl bg-card p-3 text-sm font-medium"
              >
                <House className="size-5 shrink-0 text-primary" aria-hidden="true" /> {title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            Contact Nimra for service availability.
          </p>
        )}
        <Link
          to="/seller/login"
          className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          Owner services <ArrowRight className="size-4" />
        </Link>
      </section>
      <section className="mx-auto mt-12 max-w-7xl px-4 md:mt-16">
        <div className="grid items-center gap-6 rounded-2xl border bg-gold-soft/50 p-5 md:grid-cols-[1fr_1.4fr] md:p-8">
          <div>
            <h2 className="text-2xl font-semibold text-primary md:text-3xl">
              Want to <span className="text-gold">list your property?</span>
            </h2>
            <p className="mt-2 text-sm text-muted-foreground md:text-base">
              Get professional support and wider exposure for your property through Nimra
              Properties.
            </p>
            <Button asChild className="mt-4">
              <Link to="/list-property">
                List Your Property <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
          <ValuePillars />
        </div>
      </section>
      <PublicFaq />
    </PublicLayout>
  );
}
