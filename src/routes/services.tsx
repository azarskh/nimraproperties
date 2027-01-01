import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicLayout } from "@/components/public/PublicLayout";
import { usePublicServices } from "@/lib/public-services";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/services")({
  component: Services,
  head: () => ({
    meta: [
      { title: "Property services in Pune | Nimra Properties" },
      {
        name: "description",
        content:
          "Browse professional property photography, cleaning, moving, maintenance and listing support from Nimra Properties.",
      },
    ],
  }),
});

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function Services() {
  const items = usePublicServices();
  return (
    <PublicLayout>
      <div className="mx-auto max-w-6xl px-4 py-9 md:py-14">
        <h1 className="text-3xl font-semibold tracking-tight text-primary md:text-5xl">
          Property services
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Find help preparing, photographing or managing a property. Tell Nimra what you need and
          the team will confirm the scope, availability and any charges.
        </p>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ code, title, description, includes, icon: Icon, fee, configured }) => (
            <article
              key={code}
              id={code}
              className="flex scroll-mt-24 flex-col rounded-2xl border bg-card p-5 shadow-card"
            >
              <span className="grid size-11 place-items-center rounded-xl bg-gold-soft text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-xl font-semibold text-primary">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
              {includes !== description && (
                <p className="mt-2 text-sm text-muted-foreground">{includes}</p>
              )}
              <div className="mt-auto pt-4">
                <p className="mb-2 text-sm font-semibold">
                  {fee == null ? "Request a quote" : rupees.format(fee / 100)}
                </p>
                <Button asChild variant="outline">
                  <Link
                    to={code === "promotion" ? "/seller/login" : "/request-service"}
                    search={{ service: code }}
                  >
                    {fee == null ? "Request quote" : "Request service"}
                    <span className="sr-only">: {title}</span>
                  </Link>
                </Button>
                {!configured && (
                  <Link
                    to="/contact"
                    className="ml-3 text-sm text-primary underline underline-offset-4"
                  >
                    Ask Nimra<span className="sr-only"> about {title} availability</span>
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
        {!items.length && (
          <p className="mt-4 text-muted-foreground">There are no services listed at the moment.</p>
        )}
      </div>
    </PublicLayout>
  );
}
