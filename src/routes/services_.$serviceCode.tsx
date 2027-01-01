import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { PublicLayout } from "@/components/public/PublicLayout";
import { usePublicServices, services } from "@/lib/public-services";
import { Button } from "@/components/ui/button";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export const Route = createFileRoute("/services_/$serviceCode")({
  component: ServiceDetail,
  head: ({ params }) => {
    const service = services.find(({ code }) => code === params.serviceCode);
    return {
      meta: [
        { title: `${service?.title ?? "Property service"} | Nimra Properties` },
        ...(service ? [{ name: "description", content: service.description }] : []),
      ],
    };
  },
});

function ServiceDetail() {
  const { serviceCode } = Route.useParams();
  const service = usePublicServices().find(({ code }) => code === serviceCode);
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground">
          <Link to="/services" className="text-primary underline underline-offset-4">
            All property services
          </Link>
          {service && <span aria-current="page"> / {service.title}</span>}
        </nav>
        {service ? (
          <article className="rounded-2xl border bg-card p-5 shadow-card sm:p-8">
            <span className="grid size-12 place-items-center rounded-xl bg-gold-soft text-primary">
              <service.icon className="size-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
              {service.title}
            </h1>
            <p className="mt-2 text-muted-foreground">{service.description}</p>
            <h2 className="mt-6 text-lg font-semibold text-primary">What to expect</h2>
            <p className="mt-1 leading-relaxed text-muted-foreground">{service.includes}</p>
            <h2 className="mt-6 text-lg font-semibold text-primary">How it works</h2>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              {service.code === "promotion"
                ? "Ask Nimra about eligibility, availability and current options for your listing before making a commitment."
                : "Send the property details and the work you need. Nimra will confirm availability, scope and any charges before you decide."}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4 border-t pt-5">
              <Button asChild>
                {service.code === "promotion" ? (
                  <Link to="/contact">
                    Ask about promotion <ArrowRight aria-hidden="true" />
                  </Link>
                ) : (
                  <Link to="/request-service" search={{ service: service.code }}>
                    {service.fee == null ? "Request a quote" : "Request service"}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                )}
              </Button>
              {service.fee != null && (
                <p className="text-sm font-semibold">{currency.format(service.fee / 100)}</p>
              )}
            </div>
          </article>
        ) : (
          <section>
            <h1 className="text-3xl font-semibold text-primary">Service unavailable</h1>
            <p className="mt-2 text-muted-foreground">
              This service is unavailable in the current catalogue.
            </p>
          </section>
        )}
      </main>
    </PublicLayout>
  );
}
