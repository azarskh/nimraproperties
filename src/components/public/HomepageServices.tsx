import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { usePublicServices } from "@/lib/public-services";

export function HomepageServices() {
  const items = usePublicServices();
  return (
    <section aria-labelledby="home-services" className="mx-auto mt-10 max-w-7xl px-4 md:mt-14">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="home-services"
          className="text-2xl font-semibold tracking-tight text-primary md:text-3xl"
        >
          Property services
        </h2>
        <Link
          to="/services"
          className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          View all services <ArrowRight className="size-4" />
        </Link>
      </div>
      {items.length ? (
        <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {items.map(({ code, title, description, icon: Icon }) => (
            <li key={code}>
              <Link
                to="/services"
                hash={code}
                className="group flex h-full flex-col rounded-xl border bg-card p-3 hover:border-primary/40 sm:p-4"
              >
                <span className="mb-2 grid size-10 place-items-center rounded-xl bg-gold-soft text-primary">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className="text-sm font-semibold text-primary group-hover:underline">
                  {title}
                </span>
                <span className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {description}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          There are no services listed at the moment.
        </p>
      )}
    </section>
  );
}
