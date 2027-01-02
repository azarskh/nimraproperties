import { Button } from "@/components/ui/button";
import { usePublicServices } from "@/lib/public-services";
import type { useOwnerListingAgreement } from "@/lib/owner-agreement";

export type MediaPlan = "own_photos" | "nimra_photoshoot";

export function OwnerListingOptions({
  consent,
  mediaPlan,
  onMediaPlan,
  part = "all",
}: {
  consent: ReturnType<typeof useOwnerListingAgreement>;
  mediaPlan: MediaPlan;
  onMediaPlan: (value: MediaPlan) => void;
  part?: "all" | "media" | "agreement";
}) {
  const fee = usePublicServices().find((service) => service.code === "photography")?.fee;
  const photoshootPrice =
    fee == null
      ? "Nimra will confirm the photoshoot price."
      : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(fee / 100) +
        " for the photoshoot.";
  return (
    <section className="space-y-3 rounded-lg border p-3 md:col-span-2">
      {part !== "agreement" && (
        <fieldset className="space-y-2">
          <legend className="font-semibold">How will you provide property photos?</legend>
          <label className="flex gap-2">
            <input
              type="radio"
              checked={mediaPlan === "own_photos"}
              onChange={() => onMediaPlan("own_photos")}
            />
            Upload my own photos at no charge
          </label>
          <label className="flex gap-2">
            <input
              type="radio"
              checked={mediaPlan === "nimra_photoshoot"}
              onChange={() => onMediaPlan("nimra_photoshoot")}
            />
            Request a professional Nimra photoshoot
          </label>
          {mediaPlan === "nimra_photoshoot" && (
            <p className="text-sm text-muted-foreground">
              {photoshootPrice} Nimra will confirm any applicable travel charge separately. You can
              submit now and add approved photos before publication.
            </p>
          )}
        </fieldset>
      )}
      {part !== "media" && (
        <>
          {consent.loading && <p role="status">Loading the Owner agreement…</p>}
          {consent.failed && (
            <div className="space-y-2">
              <p role="alert">Could not load the Owner agreement.</p>
              <Button type="button" variant="outline" size="sm" onClick={consent.retry}>
                Retry loading agreement
              </Button>
            </div>
          )}
          {!consent.loading && !consent.failed && !consent.agreement && (
            <p className="text-sm text-muted-foreground">
              No separate Owner agreement is currently required to submit this listing for review.
            </p>
          )}
          {consent.agreement && (
            <div className="space-y-2">
              <h3 className="font-semibold">Owner brokerage agreement</h3>
              <p className="text-sm">
                Owner brokerage is zero for rentals; for sale it is 2% below ₹1 crore and 1% at ₹1
                crore or above, on the agreed sale consideration at the token stage for new deals.
                Review the separate agreement below and the current Terms & Conditions; a prior
                accepted agreement retains its own terms.
              </p>
              <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded border bg-background p-3 text-sm leading-relaxed text-foreground">
                {consent.agreement.text}
              </p>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 size-5 shrink-0 accent-primary"
                  required
                  checked={consent.accepted}
                  onChange={(event) => consent.setAccepted(event.target.checked)}
                />
                <span>I accept the Owner brokerage agreement for this listing.</span>
              </label>
            </div>
          )}
        </>
      )}
    </section>
  );
}
