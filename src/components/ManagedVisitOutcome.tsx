import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";

const outcomeSchema = z.object({
  travel_started_at: z.string().nullable(),
  outcome: z.string().nullable(),
  can_rebook: z.boolean().optional(),
  complimentary_rebooking_used: z.boolean().optional(),
  refunds: z.array(
    z.object({
      acceptance: z.string(),
      amount_paise: z.number(),
      status: z.string(),
      completed_at: z.string().nullable(),
    }),
  ),
});
const label: Record<string, string> = {
  refund_or_reschedule: "Eligible for a refund or free rescheduling",
  refund_or_alternative: "Eligible for a refund or alternative property",
  complimentary_reschedule: "Eligible for one complimentary reschedule",
  no_refund: "No refund applies",
};
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function ManagedVisitOutcome({
  appointment,
  version,
  status,
  admin,
  onChange,
}: {
  appointment: string;
  version: string;
  status: string;
  admin: boolean;
  onChange: () => void;
}) {
  const [data, setData] = useState<z.infer<typeof outcomeSchema> | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void supabase.rpc("managed_visit_cancellation_status", { appointment }).then((result) => {
      if (!current) return;
      const parsed = outcomeSchema.safeParse(result.data);
      setData(parsed.success ? parsed.data : null);
      setFailed(!!result.error);
    });
    return () => {
      current = false;
    };
  }, [appointment, version]);

  async function act(operation: () => PromiseLike<{ error: unknown }>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await operation();
      if (error) toast.error("Could not save. Check the latest booking status or receipt details.");
      else {
        toast.success(success);
        const result = await supabase.rpc("managed_visit_cancellation_status", { appointment });
        const parsed = outcomeSchema.safeParse(result.data);
        if (parsed.success) setData(parsed.data);
        onChange();
      }
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p role="alert">Could not load travel and refund information.</p>;
  if (!data || (!data.outcome && !data.travel_started_at && !(admin && status === "scheduled")))
    return null;
  return (
    <section className="space-y-2 rounded-lg border p-4">
      <h3 className="font-semibold text-primary">Travel and cancellation</h3>
      {data.travel_started_at && <p>Nimra recorded travel commencement for this visit.</p>}
      {admin && status === "scheduled" && !data.travel_started_at && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void act(
              () =>
                supabase.rpc("mark_managed_visit_travel", {
                  appointment,
                  appointment_version: version,
                }),
              "Travel commencement recorded",
            )
          }
        >
          Record travel commencement
        </Button>
      )}
      {data.outcome && (
        <p>
          {data.outcome === "complimentary_reschedule" && data.complimentary_rebooking_used
            ? "The complimentary reschedule for this booking has already been used."
            : (label[data.outcome] ?? data.outcome)}
        </p>
      )}
      {!admin && status === "cancelled" && data.can_rebook && (
        <details>
          <summary className="cursor-pointer font-medium">Request rebooking</summary>
          <p className="my-2 text-sm">
            Your original appointment remains cancelled. Any pending refund will be applied to the
            replacement appointment if you choose to rebook.
          </p>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void act(
                () =>
                  supabase.rpc("request_managed_visit_rebooking", {
                    appointment,
                    appointment_version: version,
                  }),
                "Rebooking requested",
              )
            }
          >
            Choose rebooking
          </Button>
        </details>
      )}
      {data.refunds.map((refund) => (
        <div key={refund.acceptance} className="space-y-2 rounded border p-3">
          <p>
            Refund {money.format(refund.amount_paise / 100)} <StatusBadge status={refund.status} />
          </p>
          {admin && refund.status === "pending" && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void act(
                  () =>
                    supabase.rpc("complete_managed_visit_refund", {
                      acceptance: refund.acceptance,
                      reference: String(form.get("reference") ?? ""),
                      note: String(form.get("note") ?? ""),
                    }),
                  "Refund completion recorded",
                );
              }}
            >
              <p>Send the refund separately, then record the actual transaction here.</p>
              <label className="block space-y-1">
                <span>Refund transaction reference</span>
                <Input name="reference" required minLength={8} maxLength={35} />
              </label>
              <label className="block space-y-1">
                <span>Verification note</span>
                <Textarea name="note" required minLength={5} maxLength={1000} />
              </label>
              <Button disabled={busy}>Record refund completion</Button>
            </form>
          )}
        </div>
      ))}
    </section>
  );
}
