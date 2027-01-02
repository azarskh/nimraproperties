import { productionOrigin } from "@/lib/production-url";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  ArrowRight,
  HousePlus,
  Building2,
  House,
  KeyRound,
  LandPlot,
  LayoutGrid,
  Phone,
  Tag,
  CheckCircle2,
} from "lucide-react";
import { PublicLayout, EmptyState } from "@/components/public/PublicLayout";
import { PublicFaq } from "@/components/public/PublicFaq";
import { TransparentPricing } from "@/components/public/TransparentPricing";
import { SearchBar } from "@/components/public/SearchBar";
import heroBackground from "@/assets/nimra-brand-hero.webp";
import { HomepageServices } from "@/components/public/HomepageServices";
import { PropertyCard, PropertyCardSkeleton } from "@/components/public/PropertyCard";
import { WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import {
  listPublicProperties,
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
      <section
        id="home-hero"
        className="relative isolate -mt-16 mx-2 flex min-h-[36rem] flex-col justify-end overflow-hidden rounded-2xl border border-gold/25 bg-[#123b34] px-4 pb-5 pt-24 sm:mx-4 sm:px-7 sm:pb-7 md:-mt-[72px] md:pt-28 lg:min-h-[37rem] lg:px-10 lg:pb-9"
      >
        <img
          src={heroBackground}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          className="brand-hero-image pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[#082f29]/15 bg-gradient-to-r from-[#072c27]/40 via-[#072c27]/10 to-transparent"
        />
        <div className="mx-auto w-full max-w-7xl">
          <div className="mb-6 flex flex-col gap-5 lg:mb-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="home-hero-enter mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.17em] text-[#f4da9c]">
                <span aria-hidden="true" className="h-px w-7 bg-gold" /> Your property. Our
                priority.
              </p>
              <h1 className="home-hero-enter text-balance text-[clamp(2.25rem,4.7vw,4.2rem)] font-semibold leading-[1.04] tracking-[-0.045em] text-white">
                Find a property that feels right.
              </h1>
              <p className="home-hero-enter home-hero-subtitle mt-3 max-w-xl text-pretty text-sm text-white/95 sm:text-base">
                Explore Pune homes, plots and commercial spaces, with free guided visits arranged by
                Nimra.
              </p>
            </div>
            <ul className="home-hero-enter grid grid-cols-3 gap-2 rounded-xl bg-[#f8eee4]/95 p-3 text-xs font-medium leading-snug text-primary sm:gap-4 sm:text-sm lg:max-w-md">
              {["Free guided site visits", "No platform fee", "Personal assistance"].map(
                (label) => (
                  <li key={label} className="flex items-start gap-1.5">
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <span>{label}</span>
                  </li>
                ),
              )}
            </ul>
          </div>
          <div id="home-property-search" className="home-hero-enter home-hero-search text-left">
            <SearchBar hero />
          </div>
        </div>
      </section>

      <section className="home-hero-enter home-concierge-enter mx-auto mt-5 max-w-6xl px-4 sm:mt-7">
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-gold/30 bg-[#fcf5e9] px-5 py-5 sm:px-7 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3 sm:gap-4">
            <span className="mt-1 grid size-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-primary">
              <HousePlus className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-primary">
                Let us find your next property.
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                Tell us what you’re looking for. We’ll shortlist suitable properties and arrange
                free guided visits for you.
              </p>
            </div>
          </div>
          <Link
            to="/property-help"
            search={{ properties: "" }}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[.98] motion-safe:transition"
          >
            Find a property for me <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {!!featured?.items.length && (
        <section className="home-section-reveal mx-auto mt-10 max-w-7xl px-4">
          <h2 className="text-2xl font-semibold tracking-tight text-primary md:text-3xl">
            Featured properties
          </h2>
          <ListingCarousel properties={featured.items} label="Featured properties" />
        </section>
      )}

      <section className="home-section-reveal mx-auto mt-12 max-w-7xl px-4 md:mt-16">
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
      <HomepageServices />
      <PublicFaq />
      <section className="home-section-reveal mx-auto mt-10 max-w-7xl px-4 md:mt-14">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-gold-soft/55 px-5 py-6 md:px-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-primary">
              Want to list your property?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Reach buyers and tenants with a Nimra property listing.
            </p>
          </div>
          <Button asChild>
            <Link to="/list-property">
              List Your Property <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </section>
      <TransparentPricing />
    </PublicLayout>
  );
}
