import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";

const paymentSchema = z.object({
  acceptance_id: z.string(),
  amount_paise: z.number(),
  deadline: z.string(),
  state: z.string(),
  upi_id: z.string().nullable(),
  payee_name: z.string(),
  qr_object: z.string().nullable(),
  instructions: z.string().nullable(),
  submitted_reference: z.string().nullable(),
  booking_reference: z.string().nullable(),
});
const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const timing = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export function ManagedVisitPayment({
  appointment,
  admin,
  accepted,
  refresh,
}: {
  appointment: string;
  admin: boolean;
  accepted: boolean;
  refresh: () => void;
}) {
  const [payment, setPayment] = useState<z.infer<typeof paymentSchema> | null>(null);
  const [qr, setQr] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);

  useEffect(() => {
    let current = true;
    setQr("");
    const load = async () => {
      const result = await supabase.rpc("managed_visit_payment_status", { appointment });
      if (!current) return;
      setError(Boolean(result.error));
      const parsed = paymentSchema.safeParse(result.data);
      setPayment(parsed.success ? parsed.data : null);
      if (parsed.success && parsed.data.qr_object && parsed.data.upi_id && !admin) {
        const signed = await supabase.storage
          .from("visit-payment-qr")
          .createSignedUrl(parsed.data.qr_object, 120);
        if (current && signed.data) setQr(signed.data.signedUrl);
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [accepted, admin, appointment, revision]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payment || busy) return;
    const fields = new FormData(event.currentTarget);
    const reference = String(fields.get("reference") ?? "").trim();
    setBusy(true);
    try {
      const result = admin
        ? await supabase.rpc("review_managed_visit_payment", {
            acceptance: payment.acceptance_id,
            received: fields.get("decision") === "received",
            receipt: reference,
            received_at:
              fields.get("decision") === "received"
                ? new Date(String(fields.get("received_at")) + ":00+05:30").toISOString()
                : null,
            note: String(fields.get("note") ?? ""),
            cash_exception: fields.get("cash") === "on",
          })
        : await supabase.rpc("submit_managed_visit_payment", {
            acceptance: payment.acceptance_id,
            reference,
          });
      if (result.error) {
        toast.error(
          result.error.code === "23505"
            ? "That reference has already been recorded."
            : "Could not save payment information. Check the details and latest payment status.",
        );
        return;
      }
      toast.success(admin ? "Payment review saved" : "Reference submitted for verification");
      reload((value) => value + 1);
      refresh();
    } catch {
      toast.error("Could not save payment information. Review the entered values and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert">Could not load visit payment information.</p>;
  if (!payment) return null;
  const canPay = !admin && payment.state === "awaiting_payment" && payment.upi_id;
  const canReport = !admin && ["awaiting_payment", "expired"].includes(payment.state);
  const canReview = admin && ["awaiting_payment", "pending_verification"].includes(payment.state);
  const payable = (payment.amount_paise / 100).toFixed(2);
  const upiParams = new URLSearchParams({
    pa: payment.upi_id ?? "",
    pn: payment.payee_name,
    am: payable,
    cu: "INR",
    tn: payment.booking_reference ?? "Nimra visit",
  });

  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-primary">Visit payment</h3>
        <StatusBadge status={payment.state} />
      </div>
      <p>
        {amount.format(payment.amount_paise / 100)} · {payment.booking_reference ?? "Visit booking"}
      </p>
      {["awaiting_payment", "pending_verification", "expired"].includes(payment.state) && (
        <p className="text-muted-foreground">
          Payment deadline: {timing.format(new Date(payment.deadline))} IST
        </p>
      )}
      {payment.submitted_reference && <p>Submitted reference: {payment.submitted_reference}</p>}
      {canPay && (
        <div className="space-y-2">
          {qr && (
            <img
              src={qr}
              alt="Scan the business UPI QR to pay Nimra Properties"
              className="size-40 rounded border object-contain"
            />
          )}
          <p className="break-words">
            {payment.payee_name} · {payment.upi_id}
          </p>
          {payment.instructions && (
            <p className="whitespace-pre-wrap break-words">{payment.instructions}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href={`upi://pay?${upiParams}`}>Open UPI app</a>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!payment.upi_id) return;
                void navigator.clipboard.writeText(payment.upi_id).then(
                  () => toast.success("UPI ID copied"),
                  () => toast.error("Could not copy the UPI ID."),
                );
              }}
            >
              Copy UPI ID
            </Button>
          </div>
        </div>
      )}
      {canReport && (
        <form onSubmit={(event) => void submit(event)} className="space-y-2">
          {payment.state === "expired" && (
            <p>The slot hold expired. If you already paid, submit the reference for review.</p>
          )}
          <label className="block space-y-1">
            <span>UPI transaction reference</span>
            <Input
              name="reference"
              required
              minLength={8}
              maxLength={35}
              pattern="[A-Za-z0-9]+"
              autoComplete="off"
            />
          </label>
          <Button disabled={busy}>Submit transaction reference</Button>
        </form>
      )}
      {canReview && (
        <form onSubmit={(event) => void submit(event)} className="space-y-2">
          <p>Check the actual receipt before recording payment.</p>
          <label className="block space-y-1">
            <span>Decision</span>
            <select
              name="decision"
              className="h-10 w-full rounded-md border bg-background px-3 pr-9"
              required
              defaultValue=""
            >
              <option value="" disabled>
                Choose a decision
              </option>
              <option value="received">Actual receipt verified</option>
              <option value="reject">No matching receipt</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span>Receipt reference (required when received)</span>
            <Input
              name="reference"
              maxLength={35}
              defaultValue={payment.submitted_reference ?? ""}
            />
          </label>
          <label className="block space-y-1">
            <span>Received at (IST, required when received)</span>
            <Input type="datetime-local" name="received_at" />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="cash" /> Authorized cash exception
          </label>
          <label className="block space-y-1">
            <span>Verification note</span>
            <Textarea name="note" required minLength={5} maxLength={1000} />
          </label>
          <Button disabled={busy}>Save payment decision</Button>
        </form>
      )}
    </section>
  );
}
