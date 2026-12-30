import { useEffect, useState } from "react";
import { z } from "zod";
import type { ManagedVisitStop } from "@/lib/managed-visits";
import { readTerms } from "@/lib/listing-terms";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ManagedVisitPayment } from "./ManagedVisitPayment";
import { toast } from "sonner";

const termsSchema = z.object({
  version: z.string(),
  text: z.string(),
  fee_paise: z.number(),
  proposal_version: z.string(),
});

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const schedule = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export function ManagedVisitDetails({
  stops,
  role,
  accepted = false,
  onChange,
}: {
  stops: ManagedVisitStop[];
  role: "buyer" | "seller" | "admin";
  accepted?: boolean;
  onChange: () => void;
}) {
  const first = stops[0];
  const actionable = ["proposed", "awaiting_confirmation"].includes(first?.status ?? "");
  const [terms, setTerms] = useState<z.infer<typeof termsSchema> | null>(null);
  const [busy, setBusy] = useState(false);
  const appointment = first?.appointment_id;
  useEffect(() => {
    let active = true;
    setTerms(null);
    if (role === "buyer" && appointment && actionable && !accepted)
      void supabase.rpc("managed_visit_terms", { appointment }).then(({ data }) => {
        const parsed = termsSchema.safeParse(data);
        if (active && parsed.success) setTerms(parsed.data);
      });
    return () => {
      active = false;
    };
  }, [accepted, actionable, appointment, role, stops]);

  async function save(operation: () => PromiseLike<{ error: unknown }>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await operation();
      if (error) toast.error("Could not save this action. Review the latest appointment details.");
      else toast.success(success);
    } finally {
      setBusy(false);
      onChange();
    }
  }

  if (!first || !appointment) return null;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold text-primary">
        {role === "seller"
          ? "Property access"
          : stops.length > 1
            ? "Tour itinerary"
            : "Property access"}
      </h3>
      <ol className="space-y-2">
        {stops.map((stop) => (
          <li key={stop.position} className="space-y-2 rounded border p-3">
            <p className="font-medium">
              {stop.position}. {stop.title} {stop.reference && <small>· {stop.reference}</small>}
            </p>
            <p>
              {stop.locality}
              {stop.start && ` · ${schedule.format(new Date(stop.start))} IST`}
            </p>
            <p className="text-sm text-muted-foreground">
              {stop.access_status === "confirmed"
                ? "Access confirmed"
                : stop.access_status === "unavailable"
                  ? "Owner unavailable"
                  : "Access pending"}
            </p>
            {role === "admin" && stop.admin_access && (
              <details>
                <summary className="cursor-pointer font-medium">
                  Private Owner access details
                </summary>
                <dl className="mt-2 space-y-1 text-sm">
                  <div>
                    <dt className="inline font-medium">Owner </dt>
                    <dd className="inline">{stop.admin_access.name || "Contact not provided"}</dd>
                  </div>
                  {stop.admin_access.phone && (
                    <div>
                      <dt className="inline font-medium">Phone </dt>
                      <dd className="inline">{stop.admin_access.phone}</dd>
                    </div>
                  )}
                  {stop.admin_access.email && (
                    <div>
                      <dt className="inline font-medium">Email </dt>
                      <dd className="inline break-all">{stop.admin_access.email}</dd>
                    </div>
                  )}
                  {(() => {
                    const availability = readTerms({
                      visit_availability: stop.admin_access.availability,
                    }).visits;
                    return (
                      <>
                        {Object.entries(availability.days)
                          .filter(([, slots]) => slots.length)
                          .map(([day, slots]) => (
                            <div key={day}>
                              <dt className="inline font-medium">{day} </dt>
                              <dd className="inline">{slots.join(", ")} IST</dd>
                            </div>
                          ))}
                        {availability.dates.length > 0 && (
                          <div>
                            <dt className="inline font-medium">Unavailable </dt>
                            <dd className="inline">{availability.dates.join(", ")}</dd>
                          </div>
                        )}
                        {availability.access && (
                          <div>
                            <dt className="inline font-medium">Access </dt>
                            <dd className="inline">{availability.access}</dd>
                          </div>
                        )}
                        {availability.instructions && (
                          <div>
                            <dt className="font-medium">Instructions</dt>
                            <dd className="whitespace-pre-wrap break-words">
                              {availability.instructions}
                            </dd>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </dl>
              </details>
            )}
            {actionable &&
              stop.start &&
              Date.parse(stop.start) > Date.now() &&
              role !== "buyer" && (
                <div className="flex flex-wrap gap-2">
                  {[true, false].map((available) => (
                    <Button
                      key={String(available)}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={
                        busy || stop.access_status === (available ? "confirmed" : "unavailable")
                      }
                      onClick={() =>
                        void save(
                          () =>
                            supabase.rpc("respond_to_managed_visit_stop", {
                              appointment,
                              stop_position: stop.position,
                              version: stop.access_version,
                              available,
                            }),
                          available ? "Access confirmed" : "Unavailability recorded",
                        )
                      }
                    >
                      {available ? "Confirm property access" : "Mark unavailable"}
                    </Button>
                  ))}
                </div>
              )}
          </li>
        ))}
      </ol>
      {role !== "seller" && (
        <p>
          {first.fee_paise === null
            ? "Fee awaiting a verified quote"
            : `Quoted fee: ${money.format(first.fee_paise / 100)}`}
        </p>
      )}
      {role === "admin" &&
        stops.length > 1 &&
        !first.grouping_approved &&
        ["requested", "reschedule_requested"].includes(first.status) && (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
              void save(
                () => supabase.rpc("approve_managed_visit_group", { appointment, reason }),
                "Tour grouping approved",
              );
            }}
          >
            <label className="block space-y-1">
              <span>Why these stops form a practical route</span>
              <Textarea required name="reason" minLength={5} maxLength={1000} />
            </label>
            <Button disabled={busy}>Approve tour grouping</Button>
          </form>
        )}
      {role === "admin" && ["requested", "reschedule_requested"].includes(first.status) && (
        <details className="rounded border p-3">
          <summary className="cursor-pointer font-medium">Review visit quote</summary>
          <form
            className="mt-2 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const override = String(form.get("override") ?? "");
              const reason = String(form.get("reason") ?? "");
              void save(
                () =>
                  supabase.rpc("review_managed_visit_quote", {
                    appointment,
                    override_paise: override ? Math.round(Number(override) * 100) : null,
                    reason,
                  }),
                "Visit quote reviewed",
              );
            }}
          >
            <label className="block space-y-1">
              <span>Custom total in ₹ (optional)</span>
              <Input type="number" name="override" step="0.01" min="0" max="20000000" />
            </label>
            <label className="block space-y-1">
              <span>Reason for quote review</span>
              <Textarea name="reason" required minLength={5} maxLength={1000} />
            </label>
            <Button disabled={busy}>Save quote review</Button>
          </form>
        </details>
      )}
      {role !== "seller" && first.fee_paise != null && first.fee_paise > 0 && (
        <ManagedVisitPayment
          appointment={appointment}
          admin={role === "admin"}
          accepted={accepted}
          refresh={onChange}
        />
      )}
      {role === "buyer" && terms && !accepted && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save(
              () =>
                supabase.rpc("accept_managed_visit", {
                  appointment,
                  proposal_version: terms.proposal_version,
                  acknowledged_version: terms.version,
                  acknowledged_fee_paise: terms.fee_paise,
                }),
              "Visit proposal accepted",
            );
          }}
        >
          <h4 className="font-medium">Proposal and terms</h4>
          {first.start && <p>Proposed start: {schedule.format(new Date(first.start))} IST</p>}
          <p>Agreed charge: {money.format(terms.fee_paise / 100)}</p>
          <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
            <p className="font-medium">Your eligible visit or tour fees count toward brokerage.</p>
            <p>
              If you close a deal through Nimra, we deduct eligible, verified fees from this search
              from what you owe in brokerage. For example, if your brokerage is ₹20,000 and you
              already paid ₹500 in eligible visit fees, you pay ₹19,500 at closing.
            </p>
            <p>Brokerage is 1% of the final purchase price or one month of agreed base rent.</p>
          </div>
          <p className="text-sm font-medium">
            Agreement {terms.version} · includes cancellation and refund terms
          </p>
          <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded border p-3">
            {terms.text}
          </p>
          <label className="flex items-start gap-2">
            <input className="mt-1" type="checkbox" required />
            <span>I accept this schedule, the quoted charge and the brokerage terms above.</span>
          </label>
          <Button disabled={busy}>Accept proposal</Button>
        </form>
      )}
    </section>
  );
}
