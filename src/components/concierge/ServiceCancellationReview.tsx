import { Input } from "@/components/ui/input";
import { CONTACT, telHref } from "@/lib/constants";
import { serviceDate } from "@/lib/service-document";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { serviceQuoteCurrency, type ServiceQuoteLine } from "@/lib/service-quotes";

const schema = z.object({
  applies: z.boolean(),
  review: z
    .object({
      state: z.enum(["pending", "approved", "declined"]),
      eligible_full_refund: z.boolean(),
      refund_due_paise: z.number().nullable(),
      decision_note: z.string().nullable(),
      reason: z.string(),
      initiator: z.string(),
      refund: z
        .object({
          id: z.string(),
          amount_paise: z.number(),
          reference: z.string(),
          refunded_on: z.string(),
          verified_at: z.string(),
        })
        .nullable()
        .optional(),
    })
    .nullable(),
});
function rpc(name: string, args: Record<string, unknown>) {
  return (
    supabase.rpc as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: unknown }>
  )(name, args);
}
export function ServiceCancellationReview({
  line,
  token = null,
  admin = false,
  onChanged,
}: {
  line: ServiceQuoteLine;
  token?: string | null;
  admin?: boolean;
  onChanged?: () => void;
}) {
  const [state, setState] = useState<z.infer<typeof schema>>();
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void rpc("service_cancellation_status", { line: line.id, token }).then(({ data }) => {
      if (active) {
        const parsed = schema.safeParse(data);
        setState(parsed.success ? parsed.data : undefined);
      }
    });
    return () => {
      active = false;
    };
  }, [line.id, token, revision]);
  if (!state?.applies) return null;
  const review = state.review;
  const closed = ["cancelled", "completed", "no_show"].includes(line.appointment_status ?? "");
  async function save(name: string, args: Record<string, unknown>) {
    setBusy(true);
    setNotice("");
    try {
      const result = await rpc(name, { line: line.id, ...args });
      if (result.error) throw Error();
      reload((x) => x + 1);
      onChanged?.();
    } catch {
      setNotice("Could not save. Check the current request and contact Nimra if needed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-lg border p-3 text-sm">
      <h3 className="font-semibold text-primary">Cancellation and refund</h3>
      <p>
        Cancellation at least 24 hours before the scheduled service qualifies for a full refund of
        advance payment. Voluntary cancellations within 24 hours are normally unavailable and
        non-refundable. Nimra cancellation or nonperformance qualifies for a full refund. Statutory
        rights and fair review remain available.
      </p>
      {notice && <p role="alert">{notice}</p>}
      {review && (
        <div className="rounded bg-secondary/60 p-3 space-y-1">
          <p>Cancellation {review.state === "pending" ? "under review" : review.state}</p>
          <p>{review.reason}</p>
          {review.state === "pending" && (
            <p>
              {review.eligible_full_refund
                ? "Eligible for full refund of any verified advance payment."
                : "Within 24 hours: review reason and applicable rights."}
            </p>
          )}
          {review.decision_note && <p>{review.decision_note}</p>}
          {review.state === "approved" && (
            <p>
              {review.refund
                ? "Refund transfer verified."
                : review.refund_due_paise
                  ? serviceQuoteCurrency.format(review.refund_due_paise / 100) +
                    " refund due; transfer is not automatically processed."
                  : "No verified advance payment to refund."}{" "}
              {admin && !closed
                ? "Now confirm cancellation in Service appointment and closeout."
                : ""}
            </p>
          )}
          {review.refund && (
            <div
              className="rounded-md border bg-card p-3 space-y-1"
              aria-label="Verified refund receipt"
            >
              <h4 className="font-semibold text-primary">Verified refund receipt</h4>
              <p>Reference: {review.refund.reference}</p>
              <p>Refund amount: {serviceQuoteCurrency.format(review.refund.amount_paise / 100)}</p>
              <p>Transfer date: {review.refund.refunded_on}</p>
              <p>Verified: {serviceDate(review.refund.verified_at)}</p>
              <p className="text-xs text-muted-foreground">Receipt ID: RF-{review.refund.id}</p>
            </div>
          )}
        </div>
      )}
      {closed && !review && (
        <p>
          This service has a closed history. For a dispute, nonperformance or statutory remedy,{" "}
          <a className="underline text-primary" href={telHref(CONTACT.callPhone)}>
            contact Nimra
          </a>{" "}
          for a documented review. The service history will remain intact.
        </p>
      )}
      {admin &&
        review?.state === "approved" &&
        Boolean(review.refund_due_paise) &&
        !review.refund && (
          <details>
            <summary className="cursor-pointer text-primary underline">
              Record actual refund transfer
            </summary>
            <form
              className="space-y-2 pt-2"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                void save("admin_record_service_refund", {
                  amount_paise: Math.round(Number(form.get("amount")) * 100),
                  transfer_reference: String(form.get("reference") ?? ""),
                  transferred_on: String(form.get("date") ?? ""),
                  verified: form.get("verified") === "on",
                  note: String(form.get("note") ?? ""),
                });
              }}
            >
              <p>
                Transfer the approved amount externally first. This form only records and verifies
                the actual completed transfer.
              </p>
              <label className="block">
                Refund amount (INR)
                <Input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  defaultValue={(review.refund_due_paise ?? 0) / 100}
                  required
                />
              </label>
              <label className="block">
                Bank / UPI transfer reference
                <Input
                  name="reference"
                  minLength={6}
                  maxLength={50}
                  pattern="[A-Za-z0-9-]{6,50}"
                  required
                />
              </label>
              <label className="block">
                Actual transfer date
                <Input
                  name="date"
                  type="date"
                  max={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}
                  required
                />
              </label>
              <label className="block">
                Verification note
                <Textarea name="note" minLength={5} maxLength={1000} required />
              </label>
              <label className="flex gap-2">
                <input type="checkbox" name="verified" required />I verified the actual refund
                transfer, amount and reference.
              </label>
              <Button disabled={busy}>Record verified refund</Button>
            </form>
          </details>
        )}
      {!closed && (!review || (admin && review.state === "declined")) && (
        <details>
          <summary className="cursor-pointer text-primary underline">
            {admin ? "Record cancellation request" : "Request cancellation or review"}
          </summary>
          <form
            className="space-y-2 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void save("request_service_cancellation", {
                token,
                reason: String(form.get("reason") ?? ""),
                nimra_initiated: form.get("initiator") === "nimra",
              });
            }}
          >
            {admin && (
              <label className="block">
                Requested by
                <select
                  name="initiator"
                  className="block w-full rounded-md border bg-background p-2"
                >
                  <option value="customer">Customer</option>
                  <option value="nimra">Nimra (including nonperformance)</option>
                </select>
              </label>
            )}
            <label className="block">
              Reason / circumstances
              <Textarea name="reason" minLength={5} maxLength={1000} required />
            </label>
            <Button disabled={busy}>Submit for review</Button>
          </form>
        </details>
      )}
      {admin && review?.state === "pending" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const approve = form.get("decision") === "approve";
            void save("admin_review_service_cancellation", {
              approve,
              full_refund: approve,
              note: String(form.get("note") ?? ""),
            });
          }}
        >
          <label className="block">
            Decision
            <select name="decision" className="block w-full rounded-md border bg-background p-2">
              <option value="approve">
                Approve cancellation and full refund of verified payment
              </option>
              {!review.eligible_full_refund && (
                <option value="decline">
                  Decline late voluntary cancellation (document fair review)
                </option>
              )}
            </select>
          </label>
          <label className="block">
            Decision and next steps
            <Textarea name="note" minLength={5} maxLength={1000} required />
          </label>
          <Button disabled={busy}>Save decision (does not transfer money)</Button>
        </form>
      )}
    </section>
  );
}
