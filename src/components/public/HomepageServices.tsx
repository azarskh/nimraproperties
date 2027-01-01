import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Pause, Play } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel";
import { Button } from "@/components/ui/button";
import { usePublicServices } from "@/lib/public-services";

export function HomepageServices() {
  const items = usePublicServices();
  const [api, setApi] = useState<CarouselApi>();
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!api || paused || hovered || focused || reducedMotion) return;
    const timer = window.setInterval(() => {
      if (document.hidden || api.scrollSnapList().length < 2) return;
      if (api.canScrollNext()) api.scrollNext();
      else api.scrollTo(0, true);
    }, 8500);
    return () => window.clearInterval(timer);
  }, [api, paused, hovered, focused, reducedMotion]);

  return (
    <section
      aria-labelledby="home-services"
      className="home-section-reveal mx-auto mt-10 max-w-7xl px-4 md:mt-14"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="home-services"
          className="text-2xl font-semibold tracking-tight text-primary md:text-3xl"
        >
          Property services
        </h2>
        <Link
          to="/services"
          className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          View all services <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      {items.length ? (
        <Carousel
          aria-label="Property services"
          className="mt-2"
          opts={{ align: "start", duration: reducedMotion ? 0 : 26 }}
          setApi={setApi}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocusCapture={() => setFocused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
          }}
        >
          <div onPointerDown={() => setPaused(true)}>
            <CarouselContent className="py-2">
              {items.map(({ code, title, description, icon: Icon }) => (
                <CarouselItem
                  key={code}
                  className="basis-[78%] sm:basis-1/2 md:basis-1/3 xl:basis-1/4"
                >
                  <Link
                    to="/services/$serviceCode"
                    params={{ serviceCode: code }}
                    className="group flex h-full min-h-36 flex-col rounded-xl border bg-card p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary hover:border-primary/40 hover:shadow-card active:bg-secondary motion-safe:transition"
                  >
                    <span className="mb-3 grid size-10 place-items-center rounded-xl bg-gold-soft text-primary">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold text-primary">
                      {title}
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 shrink-0 motion-safe:transition-transform group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5"
                      />
                    </span>
                    <span className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {description}
                    </span>
                  </Link>
                </CarouselItem>
              ))}
            </CarouselContent>
          </div>
          <div className="mt-2 flex justify-end gap-2">
            {!reducedMotion && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={paused ? "Play service carousel" : "Pause service carousel"}
                onClick={() => setPaused(!paused)}
              >
                {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
              </Button>
            )}
            <CarouselPrevious className="static translate-y-0" />
            <CarouselNext className="static translate-y-0" />
          </div>
        </Carousel>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          There are no services listed at the moment.
        </p>
      )}
    </section>
  );
}
