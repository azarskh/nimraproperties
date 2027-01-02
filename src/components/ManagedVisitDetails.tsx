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
  const free = first?.free_guided_visit === true;
  const actionable = ["proposed", "awaiting_confirmation"].includes(first?.status ?? "");
  const [terms, setTerms] = useState<z.infer<typeof termsSchema> | null>(null);
  const [busy, setBusy] = useState(false);
  const appointment = first?.appointment_id;
  useEffect(() => {
    let active = true;
    setTerms(null);
    if (role === "buyer" && appointment && actionable && !accepted && !free)
      void supabase.rpc("managed_visit_terms", { appointment }).then(({ data }) => {
        const parsed = termsSchema.safeParse(data);
        if (active && parsed.success) setTerms(parsed.data);
      });
    return () => {
      active = false;
    };
  }, [accepted, actionable, appointment, free, role, stops]);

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
  const closed = ["cancelled", "completed", "no_show"].includes(first.status);
  const labels = free
    ? ["Request", "Coordinate access", "Confirm schedule", "Visit completed"]
    : ["Request", "Arrange", "Review & book", "Confirmed"];
  const accessReady = stops.every((stop) => stop.access_status === "confirmed");
  const stage = free
    ? first.status === "completed"
      ? 3
      : first.status === "scheduled" || (actionable && accessReady)
        ? 2
        : first.start || first.status === "reschedule_requested"
          ? 1
          : 0
    : first.status === "scheduled" || first.status === "completed"
      ? 3
      : terms ||
          accepted ||
          (role === "admin" && actionable && accessReady && first.fee_paise != null)
        ? 2
        : first.start || first.status === "reschedule_requested"
          ? 1
          : 0;
  const ownerStage =
    first.status === "scheduled" || first.status === "completed"
      ? 2
      : stops.every((stop) => stop.access_status !== "pending")
        ? 1
        : 0;
  const adminNextAction = free
    ? first.status === "scheduled"
      ? "The schedule is confirmed and appears on the calendar."
      : actionable && accessReady
        ? "Confirm the schedule after the Seeker agrees to the proposed time."
        : "Coordinate a time and confirm Owner access at each property."
    : stage === 3
      ? "The booking is confirmed and appears on the appointment calendar."
      : stage === 2
        ? "Check the Seeker’s acceptance and verify the receipt if payment is required."
        : first.start
          ? "Coordinate access for each property before the Seeker reviews the final proposal."
          : "Verify the driving distances and arrange a time that works for each stop.";
  const showItinerary =
    role !== "buyer" || Boolean(terms) || accepted || stage === 3 || (free && stage === 2);
  return (
    <section className="space-y-3 rounded-lg border p-4">
      {free && (
        <p className="text-sm font-semibold text-primary">Free guided visit · No visit charges</p>
      )}
      {(role === "buyer" || role === "admin") && !closed && (
        <ol aria-label="Guided booking progress" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {labels.map((label, index) => (
            <li
              key={label}
              aria-current={index === stage ? "step" : undefined}
              className={
                index === stage
                  ? "rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-primary"
                  : "rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
              }
            >
              {index + 1}. {label}
            </li>
          ))}
        </ol>
      )}
      {role === "admin" && !closed && (
        <p className="text-sm text-muted-foreground">{adminNextAction}</p>
      )}
      {role === "buyer" && actionable && !accepted && !terms && (!free || !accessReady) && (
        <p className="text-sm text-muted-foreground">
          {free
            ? "Nimra is coordinating access. Your proposed time will appear here when it’s ready to review."
            : "Nimra is coordinating access and pricing. Your final proposal will appear here when it’s ready to review."}
        </p>
      )}
      {role === "seller" && !closed && first.start && (
        <ol aria-label="Property access progress" className="grid gap-2 sm:grid-cols-3">
          {["Availability requested", "Response submitted", "Visit confirmed"].map(
            (label, index) => (
              <li
                key={label}
                aria-current={index === ownerStage ? "step" : undefined}
                className={
                  index === ownerStage
                    ? "rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-primary"
                    : "rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
                }
              >
                {label}
              </li>
            ),
          )}
        </ol>
      )}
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
              {role !== "seller" && stops.length > 1 && `${stop.position}. `}
              {stop.title} {stop.reference && <small>· {stop.reference}</small>}
            </p>
            <p>
              {stop.locality}
              {stop.start && showItinerary && ` · ${schedule.format(new Date(stop.start))} IST`}
            </p>
            {showItinerary && (
              <p className="text-sm text-muted-foreground">
                {stop.access_status === "confirmed"
                  ? "Access confirmed"
                  : stop.access_status === "unavailable"
                    ? "Owner unavailable"
                    : "Access pending"}
              </p>
            )}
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
      {free && first.meeting_point && showItinerary && (
        <p className="text-sm">
          <strong>Nimra meeting point:</strong>{" "}
          {first.meeting_map ? (
            <a className="underline" href={first.meeting_map} target="_blank" rel="noreferrer">
              {first.meeting_point}
            </a>
          ) : (
            first.meeting_point
          )}
        </p>
      )}
      {!free && (role === "admin" || (role === "buyer" && (terms || accepted || stage === 3))) && (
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
          <details className="rounded border p-3">
            <summary className="cursor-pointer font-medium">Review tour grouping</summary>
            <form
              className="mt-3 space-y-2"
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
          </details>
        )}
      {!free &&
        role === "admin" &&
        ["requested", "reschedule_requested"].includes(first.status) && (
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
      {!free && role !== "seller" && first.fee_paise != null && first.fee_paise > 0 && (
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
              from what you owe in brokerage. For example, on ₹15,000 total brokerage, a ₹250
              eligible visit fee leaves ₹14,750 to pay at closing.
            </p>
            <p>
              These historical bookings retain their accepted terms. Current sale brokerage is 2%
              below ₹1 crore or 1% at ₹1 crore and above each from Seeker and Owner and rental
              brokerage is one month’s base rent from the Seeker only. New guided visits are free.
            </p>
          </div>
          <p className="text-sm font-medium">
            Agreement {terms.version} · includes cancellation and refund terms
          </p>
          <details className="rounded-lg border px-3">
            <summary className="cursor-pointer py-2 text-sm font-medium">
              Read the complete agreement
            </summary>
            <p className="whitespace-pre-wrap break-words pb-3 text-sm">{terms.text}</p>
          </details>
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
