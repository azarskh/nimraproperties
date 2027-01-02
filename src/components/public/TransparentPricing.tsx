import { Link } from "@tanstack/react-router";
import { CheckCircle2, FileText, House, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NIMRA_BROKERAGE } from "@/lib/nimra-terms";

const inr = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

export function TransparentPricing() {
  return (
    <section id="pricing" className="home-section-reveal mx-auto mt-12 max-w-7xl px-4 md:mt-16">
      <div className="rounded-2xl border bg-card p-5 sm:p-8 md:p-10">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Transparent pricing
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
            No hidden charges. Pay brokerage only when you agree a deal.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Nimra Properties personally assists you with finding, listing and visiting properties
            without upfront platform fees or paid plans.
          </p>
        </div>
        <ul className="mt-5 grid gap-2 text-sm font-medium text-primary sm:grid-cols-2 lg:grid-cols-4">
          {[
            "No platform fee or paid plan",
            "Free property listing",
            "Free guided site visits",
            "Personal property assistance",
          ].map((label) => (
            <li key={label} className="flex items-start gap-2 rounded-lg bg-secondary/55 p-3">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {label}
            </li>
          ))}
        </ul>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <article className="rounded-xl border bg-background p-5 space-y-3">
            <div className="flex items-center gap-2 text-primary">
              <House aria-hidden="true" className="size-5" />
              <h3 className="font-semibold">Buying or selling</h3>
            </div>
            <p className="text-3xl font-semibold tracking-tight text-primary">
              {NIMRA_BROKERAGE.salePercentEach}% /{" "}
              {NIMRA_BROKERAGE.salePercentEachAtOrAboveThreshold}%{" "}
              <span className="text-base font-medium">from each party</span>
            </p>
            <p className="text-sm text-muted-foreground">
              Below ₹1 crore, 2% from each party; at ₹1 crore or above, 1% from each party, on the
              final agreed sale value. Payable at the agreed token-payment stage.
            </p>
            <p className="rounded-lg border bg-card p-3 text-sm">
              Example: {inr(NIMRA_BROKERAGE.exampleSale)} sale → Owner{" "}
              {inr(NIMRA_BROKERAGE.exampleSaleEach)} + Seeker {inr(NIMRA_BROKERAGE.exampleSaleEach)}{" "}
              brokerage. At ₹1 crore, each party pays ₹1 lakh.
            </p>
          </article>
          <article className="rounded-xl border bg-background p-5 space-y-3">
            <div className="flex items-center gap-2 text-primary">
              <KeyRound aria-hidden="true" className="size-5" />
              <h3 className="font-semibold">Renting</h3>
            </div>
            <p className="text-3xl font-semibold tracking-tight text-primary">
              1 month's rent <span className="text-base font-medium">from the Seeker</span>
            </p>
            <p className="text-sm text-muted-foreground">
              One-time brokerage equal to the first month's agreed rent, payable at the agreed token
              stage. Rental Owners pay ₹0 brokerage.
            </p>
            <p className="rounded-lg border bg-card p-3 text-sm">
              Example: {inr(NIMRA_BROKERAGE.exampleRent)}/month rent → Seeker{" "}
              {inr(NIMRA_BROKERAGE.exampleRent)} and Owner ₹0 brokerage.
            </p>
          </article>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-secondary/45 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
            <div>
              <h3 className="font-medium text-primary">Optional property services</h3>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Request painting, plumbing, photography or other assistance. Nimra Properties
                assesses the scope and shares a quotation, after inspection if necessary. Pay only
                for the services you explicitly accept. Advance payment is required before
                confirming the schedule.
              </p>
            </div>
          </div>
          <Button variant="outline" asChild>
            <Link to="/services">Explore services</Link>
          </Button>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Any applicable statutory expenses or taxes are disclosed separately.{" "}
          <Link to="/terms" className="font-medium text-primary underline underline-offset-4">
            Read our full Terms &amp; Conditions.
          </Link>
        </p>
      </div>
    </section>
  );
}
