import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicLayout } from "@/components/public/PublicLayout";
import { CONTACT, telHref } from "@/lib/constants";
import { NIMRA_TERMS_SECTIONS, NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { productionOrigin } from "@/lib/production-url";
import { ArrowLeft, Mail, Phone, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/terms")({
  head: () => ({
    links: [{ rel: "canonical", href: productionOrigin + "/terms" }],
    meta: [
      { title: "Terms & Conditions | Nimra Properties" },
      {
        name: "description",
        content:
          "Nimra Properties' transparent brokerage, free guided visits, listing, and optional service terms.",
      },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <PublicLayout>
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-14">
        <Button asChild variant="ghost" className="mb-5 pl-0 text-primary hover:bg-transparent">
          <Link to="/">
            <ArrowLeft className="size-4" /> Back to home
          </Link>
        </Button>
        <header className="rounded-2xl border bg-card p-6 sm:p-9">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <ShieldCheck className="size-5" aria-hidden="true" /> Transparent pricing and customer
            consent
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
            Terms & Conditions
          </h1>
          <p className="mt-3 max-w-3xl text-muted-foreground leading-relaxed">
            Please read how Nimra Properties handles listings, free guided visits, brokerage and
            optional property services before submitting a request or accepting a quotation.
          </p>
          <p className="mt-4 text-xs text-muted-foreground">Terms version: {NIMRA_TERMS_VERSION}</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border bg-secondary/60 p-3">
              <p className="font-semibold text-primary">Free to explore and list</p>
              <p className="mt-1 text-sm text-muted-foreground">
                No platform, listing or visit fee.
              </p>
            </div>
            <div className="rounded-lg border bg-secondary/60 p-3">
              <p className="font-semibold text-primary">Sale: 2% / 1% each</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Below ₹1 crore: 2% each. At ₹1 crore or above: 1% each.
              </p>
            </div>
            <div className="rounded-lg border bg-secondary/60 p-3">
              <p className="font-semibold text-primary">Rental: one month's rent</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Seeker pays; rental Owner pays ₹0.
              </p>
            </div>
          </div>
        </header>
        <div className="mt-7 grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside
            className="lg:sticky lg:top-24 lg:self-start rounded-xl border bg-card p-4"
            aria-label="Contents"
          >
            <h2 className="font-semibold text-primary">Contents</h2>
            <ol className="mt-3 space-y-1">
              {NIMRA_TERMS_SECTIONS.map((section) => (
                <li key={section.id}>
                  <a
                    className="block rounded-md px-2 py-2 text-sm text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary"
                    href={"#" + section.id}
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </aside>
          <article className="min-w-0 divide-y rounded-xl border bg-card px-5 sm:px-8">
            {NIMRA_TERMS_SECTIONS.map((section) => (
              <section id={section.id} key={section.id} className="scroll-mt-28 space-y-3 py-6">
                <h2 className="text-lg font-semibold text-primary sm:text-xl">{section.title}</h2>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="text-sm leading-7 text-foreground/90 sm:text-base">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
            <section className="py-6 space-y-3">
              <h2 className="text-lg font-semibold text-primary">Contact Nimra Properties</h2>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline" asChild>
                  <a href={telHref(CONTACT.callPhone)}>
                    <Phone className="size-4" /> {CONTACT.callPhone}
                  </a>
                </Button>
                <Button variant="outline" asChild>
                  <a href={"mailto:" + CONTACT.email}>
                    <Mail className="size-4" /> Email us
                  </a>
                </Button>
              </div>
              <p className="text-sm text-muted-foreground break-words">{CONTACT.email}</p>
            </section>
          </article>
        </div>
      </section>
    </PublicLayout>
  );
}
