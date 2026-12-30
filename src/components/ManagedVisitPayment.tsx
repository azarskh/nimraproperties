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
  upi_mobile: z.string().nullish(),
  payee_name: z.string(),
  qr_object: z.string().nullable(),
  instructions: z.string().nullable(),
  submitted_reference: z.string().nullable(),
  booking_reference: z.string().nullable(),
  screenshot_object: z.string().nullish(),
  submitted_at: z.string().nullish(),
  receipt_reference: z.string().nullish(),
  received_at: z.string().nullish(),
});
const evidenceBucket = "visit-payment-evidence";
const imageExtensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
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
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [proof, setProof] = useState("");
  const [proofError, setProofError] = useState(false);
  const [decision, setDecision] = useState("");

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

  useEffect(() => {
    if (!screenshot) return;
    const url = URL.createObjectURL(screenshot);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreview("");
    };
  }, [screenshot]);

  const proofPath = payment?.screenshot_object;
  useEffect(() => {
    setProof("");
    setProofError(false);
    if (!proofPath) return;
    let active = true;
    let url = "";
    async function loadProof(path: string) {
      const { data, error } = await supabase.storage.from(evidenceBucket).download(path);
      if (!active) return;
      if (error || !data) {
        setProofError(true);
        return;
      }
      const mime = path.endsWith(".png")
        ? "image/png"
        : path.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";
      url = URL.createObjectURL(new Blob([data], { type: mime }));
      setProof(url);
    }
    void loadProof(proofPath).catch(() => {
      if (active) setProofError(true);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [proofPath]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payment || busy) return;
    const fields = new FormData(event.currentTarget);
    const reference = String(fields.get("reference") ?? "").trim();
    setBusy(true);
    try {
      let screenshotPath = "";
      if (!admin) {
        if (!screenshot) {
          toast.error("Choose a screenshot of your completed UPI payment.");
          return;
        }
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
          toast.error("Sign in again before submitting your payment.");
          return;
        }
        screenshotPath = `${data.user.id}/${payment.acceptance_id}/${crypto.randomUUID()}.${imageExtensions[screenshot.type]}`;
        const uploaded = await supabase.storage
          .from(evidenceBucket)
          .upload(screenshotPath, screenshot);
        if (uploaded.error) {
          toast.error(
            "Could not upload your screenshot. Your payment was not submitted. Try again.",
          );
          return;
        }
      }
      const result = admin
        ? await supabase.rpc("review_managed_visit_payment_with_evidence", {
            acceptance: payment.acceptance_id,
            received: fields.get("decision") === "received",
            receipt: reference,
            received_at:
              fields.get("decision") === "received"
                ? new Date(String(fields.get("received_at")) + ":00+05:30").toISOString()
                : null,
            note: String(fields.get("note") ?? ""),
            cash_exception: fields.get("cash") === "on",
            receipt_checked: fields.get("receipt_checked") === "on",
          })
        : await supabase.rpc("submit_managed_visit_payment", {
            acceptance: payment.acceptance_id,
            reference,
            screenshot: screenshotPath,
          });
      if (result.error) {
        if (screenshotPath) {
          // Storage policies protect attached evidence if the response was lost after commit.
          await supabase.storage
            .from(evidenceBucket)
            .remove([screenshotPath])
            .catch(() => {});
        }
        toast.error(
          result.error.code === "23505"
            ? "That reference has already been recorded."
            : "Could not save payment information. Check the details and latest payment status.",
        );
        return;
      }
      toast.success(admin ? "Payment review saved" : "Payment submitted for verification");
      setScreenshot(null);
      setDecision("");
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
  const cashOnly = payment.state === "awaiting_payment";
  const canReview = admin && (cashOnly || payment.state === "pending_verification");
  const payable = (payment.amount_paise / 100).toFixed(2);
  const upiParams = new URLSearchParams({
    pa: payment.upi_id ?? "",
    pn: payment.payee_name,
    am: payable,
    cu: "INR",
    tn: payment.booking_reference ?? "Nimra visit",
  });
  function copyIdentifier(value: string, label: string) {
    void navigator.clipboard.writeText(value).then(
      () => toast.success(`${label} copied`),
      () => toast.error(`Could not copy the ${label}.`),
    );
  }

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
      {!admin && payment.state === "pending_verification" && (
        <p role="status" className="text-sm text-muted-foreground">
          Payment submitted. Nimra will check the receipt and update your booking here.
        </p>
      )}
      {payment.submitted_at && (
        <p>Submitted: {timing.format(new Date(payment.submitted_at))} IST</p>
      )}
      {payment.receipt_reference && <p>Recorded receipt: {payment.receipt_reference}</p>}
      {payment.received_at && <p>Received: {timing.format(new Date(payment.received_at))} IST</p>}
      {proof && (
        <figure className="space-y-1">
          <figcaption className="text-sm font-medium">Submitted payment screenshot</figcaption>
          <a
            href={proof}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open payment screenshot at full size"
          >
            <img
              src={proof}
              alt="Submitted UPI payment screenshot"
              className="max-h-56 max-w-full rounded border object-contain"
            />
          </a>
        </figure>
      )}
      {proofError && (
        <p role="alert">Could not open the payment screenshot. Reload the page to try again.</p>
      )}
      {canPay && (
        <div className="space-y-2">
          {qr ? (
            <img
              src={qr}
              alt="Scan the business UPI QR to pay Nimra Properties"
              className="size-40 rounded border object-contain"
            />
          ) : (
            <p className="text-sm">Use the UPI app or the UPI ID below if the QR is unavailable.</p>
          )}
          <p className="break-words">
            {payment.payee_name} · {payment.upi_id}
          </p>
          {payment.upi_mobile && <p>UPI mobile: +91 {payment.upi_mobile}</p>}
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
                copyIdentifier(payment.upi_id, "UPI ID");
              }}
            >
              Copy UPI ID
            </Button>
            {payment.upi_mobile && (
              <Button
                type="button"
                variant="outline"
                onClick={() => copyIdentifier(`+91${payment.upi_mobile}`, "UPI mobile number")}
              >
                Copy UPI mobile number
              </Button>
            )}
          </div>
        </div>
      )}
      {canReport && (
        <form onSubmit={(event) => void submit(event)} className="space-y-2">
          {payment.state === "expired" && (
            <p>
              The slot hold expired. If you already paid, send your reference and screenshot for
              review.
            </p>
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
          <label className="block space-y-1">
            <span>{screenshot ? "Replace payment screenshot" : "Upload payment screenshot"}</span>
            <Input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              aria-describedby="visit-screenshot-hint"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (!file) return;
                if (!imageExtensions[file.type] || !file.size || file.size > 5 * 1024 * 1024) {
                  toast.error("Choose a PNG, JPEG or WebP screenshot up to 5 MB.");
                  return;
                }
                setScreenshot(file);
              }}
            />
          </label>
          <p id="visit-screenshot-hint" className="text-sm text-muted-foreground">
            Required. Choose a PNG, JPEG or WebP up to 5 MB that shows the transaction reference.
          </p>
          {preview && (
            <img
              src={preview}
              alt="Payment screenshot preview"
              className="max-h-48 max-w-full rounded border object-contain"
            />
          )}
          <Button disabled={busy || !screenshot}>
            {busy ? "Submitting…" : "Submit payment for review"}
          </Button>
        </form>
      )}
      {canReview && (
        <form onSubmit={(event) => void submit(event)} className="space-y-2">
          <p>
            Check the amount and reference against the actual receipt in the business account. A
            screenshot alone does not confirm receipt.
          </p>
          <label className="block space-y-1">
            <span>Decision</span>
            <select
              name="decision"
              className="h-10 w-full rounded-md border bg-background px-3 pr-9"
              required
              value={decision}
              onChange={(event) => setDecision(event.target.value)}
            >
              <option value="" disabled>
                Choose a decision
              </option>
              <option value="received" disabled={!cashOnly && !proof}>
                Actual receipt verified
              </option>
              <option value="reject">No matching receipt</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span>Receipt reference (required when received)</span>
            <Input
              name="reference"
              required={decision === "received"}
              maxLength={35}
              defaultValue={payment.submitted_reference ?? ""}
            />
          </label>
          <label className="block space-y-1">
            <span>Received at (IST, required when received)</span>
            <Input type="datetime-local" name="received_at" required={decision === "received"} />
          </label>
          {cashOnly && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="cash" required /> Authorized cash exception
            </label>
          )}
          {decision === "received" && (
            <label className="flex items-start gap-2">
              <input type="checkbox" name="receipt_checked" className="mt-1" required />
              <span>I verified the amount, reference and time against the actual receipt.</span>
            </label>
          )}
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
