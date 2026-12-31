import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const proposal = z.object({
  offer: z.string(),
  properties: z.array(z.object({ reference: z.string(), title: z.string(), locality: z.string() })),
  before_paise: z.number().nullable(),
  charge_paise: z.number(),
  note: z.string(),
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function ManagedItineraryChange({
  appointment,
  version,
  status,
  admin,
  free = false,
  onSaved,
}: {
  appointment: string;
  version: string;
  status: string;
  admin: boolean;
  free?: boolean;
  onSaved: () => void;
}) {
  const [offer, setOffer] = useState<z.infer<typeof proposal> | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    let relevant = true;
    void supabase
      .rpc("current_managed_visit_itinerary_change", { appointment })
      .then(({ data }) => {
        const parsed = proposal.safeParse(data);
        if (relevant) setOffer(parsed.success ? parsed.data : null);
      });
    return () => {
      relevant = false;
    };
  }, [appointment, version, revision]);

  async function save(action: () => PromiseLike<{ error: unknown }>, message: string) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await action();
      if (error)
        toast.error(
          free
            ? "Could not save. Check that the properties are still available and review the latest proposal."
            : "Could not save. Check the available properties, latest proposal and any existing payment.",
        );
      else {
        toast.success(message);
        reload((value) => value + 1);
        onSaved();
      }
    } finally {
      setBusy(false);
    }
  }

  const canOffer =
    admin &&
    (["requested", "reschedule_requested"].includes(status) || (!free && status === "cancelled"));
  if (!canOffer && !offer) return null;

  return (
    <section className="space-y-2 rounded-lg border p-4">
      <h3 className="font-semibold text-primary">Itinerary changes</h3>
      {offer && (
        <div className="space-y-2 rounded border p-3">
          <p>Proposed replacement itinerary</p>
          <ol className="list-decimal space-y-1 pl-6">
            {offer.properties.map((stop) => (
              <li key={stop.reference}>
                {stop.reference} · {stop.title} · {stop.locality}
              </li>
            ))}
          </ol>
          <p className="whitespace-pre-wrap break-words">{offer.note}</p>
          {!free && (
            <p>
              {offer.before_paise != null && (
                <>Previous charge {money.format(offer.before_paise / 100)} · </>
              )}
              Revised charge {money.format(offer.charge_paise / 100)}
            </p>
          )}
          {admin ? (
            <p>Awaiting Seeker approval.</p>
          ) : (
            <Button
              disabled={busy}
              onClick={() =>
                void save(
                  () =>
                    supabase.rpc("accept_managed_visit_itinerary_change", {
                      offer: offer.offer,
                      fee_paise: free ? 0 : offer.charge_paise,
                    }),
                  "Revised itinerary accepted",
                )
              }
            >
              {free ? "Accept updated itinerary" : "Accept itinerary and charge"}
            </Button>
          )}
        </div>
      )}
      {canOffer && (
        <details>
          <summary className="cursor-pointer font-medium">Offer a revised itinerary</summary>
          <form
            className="mt-2 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void save(
                () =>
                  supabase.rpc("offer_managed_visit_itinerary_change", {
                    appointment,
                    appointment_version: version,
                    references_text: String(fields.get("references") ?? ""),
                    reason: String(fields.get("reason") ?? ""),
                  }),
                "Replacement itinerary offered",
              );
            }}
          >
            <label className="block">
              One to three property references, in visit order
              <Input name="references" placeholder="PR-2026-0001, PR-2026-0002" required />
            </label>
            <label className="block">
              Reason and route details shared with the Seeker
              <Textarea name="reason" required minLength={5} maxLength={1000} />
            </label>
            <Button disabled={busy}>Offer revised itinerary</Button>
          </form>
        </details>
      )}
    </section>
  );
}
