import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

const paymentSchema = z.object({
  amount: z.number(),
  state: z.string(),
  id: z.string().nullable(),
  reference: z.string().nullable(),
  proof: z.string().nullable(),
  upi_id: z.string().nullable(),
  name: z.string().nullable(),
  note: z.string().nullable(),
});
const extensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
const bucket = "visit-payment-evidence";

export function ConciergeServicePayment({
  quote,
  admin = false,
  onChanged,
}: {
  quote: string;
  admin?: boolean;
  onChanged?: () => void;
}) {
  const [payment, setPayment] = useState<z.infer<typeof paymentSchema>>();
  const [loadState, setLoadState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [busy, setBusy] = useState(false);
  const [retry, reload] = useState(0);
  const [evidence, setEvidence] = useState<File>();
  const [preview, setPreview] = useState("");
  const [savedProof, setSavedProof] = useState("");
  const [issue, setIssue] = useState("");
  useEffect(() => {
    let active = true;
    setLoadState("loading");
    setPayment(undefined);
    void supabase.rpc("concierge_service_payment", { quote }).then(
      ({ data, error }) => {
        if (!active) return;
        const parsed = paymentSchema.safeParse(data);
        if (!error && parsed.success) {
          setPayment(parsed.data);
          setLoadState("ready");
        } else setLoadState("unavailable");
      },
      () => {
        if (active) setLoadState("unavailable");
      },
    );
    return () => {
      active = false;
    };
  }, [quote, retry]);

  useEffect(() => {
    if (!evidence) return;
    const url = URL.createObjectURL(evidence);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreview("");
    };
  }, [evidence]);

  const proof = payment?.proof;
  useEffect(() => {
    if (!proof || !admin) return;
    let active = true;
    let url = "";
    void supabase.storage
      .from(bucket)
      .download(proof)
      .then(({ data }) => {
        if (active && data) {
          url = URL.createObjectURL(data);
          setSavedProof(url);
        }
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [proof, admin]);

  if (!payment)
    return admin ? (
      <div className="rounded-lg border bg-card p-3 text-sm">
        {loadState === "loading" ? (
          <p role="status">Loading advance payment details...</p>
        ) : (
          <>
            <p role="alert" className="text-destructive">
              Payment details could not be loaded. Do not confirm the service until the payment is
              verified.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={() => reload((v) => v + 1)}
            >
              Retry
            </Button>
          </>
        )}
      </div>
    ) : null;
  const amount = (payment.amount / 100).toFixed(2);
  const upi = payment.upi_id
    ? "upi://pay?" +
      new URLSearchParams({
        pa: payment.upi_id,
        pn: payment.name ?? "Nimra Properties",
        am: amount,
        cu: "INR",
      })
    : null;
  const canSubmit =
    (!!upi || (admin && payment.state !== "disabled")) &&
    ["awaiting_payment", "rejected"].includes(payment.state);
  const status = {
    disabled: "Checkout is currently unavailable.",
    awaiting_payment: "Payment details",
    pending: "Payment submitted — awaiting verification",
    verified: "Payment verified",
    rejected: "A corrected receipt is needed",
  }[payment.state];
  return (
    <section className="space-y-3 rounded-lg border bg-card p-3">
      <h3 className="font-medium text-primary">Service payment</h3>
      <p className="text-sm">
        {status} · ₹{amount}
      </p>
      {payment.note && <p className="text-sm">{payment.note}</p>}
      {issue && (
        <p role="alert" className="text-sm text-destructive">
          {issue}
        </p>
      )}
      {payment.reference && (
        <p className="break-all text-sm">Transaction reference {payment.reference}</p>
      )}
      {admin &&
        payment.state === "pending" &&
        (savedProof ? (
          <a href={savedProof} target="_blank" rel="noreferrer">
            <img
              alt="Submitted service payment proof"
              src={savedProof}
              className="max-h-64 max-w-full rounded-md object-contain"
            />
          </a>
        ) : (
          <p className="text-sm">Checking submitted image…</p>
        ))}
      {canSubmit && (
        <>
          {upi && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="break-all text-sm">{payment.upi_id}</span>
              <Button asChild variant="outline">
                <a href={upi}>Open UPI app</a>
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(payment.upi_id ?? "")
                    .catch(() => setIssue("Select the UPI ID to copy it."))
                }
              >
                Copy UPI ID
              </Button>
            </div>
          )}
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy || !evidence) return;
              const ref = String(new FormData(event.currentTarget).get("reference") ?? "");
              const objectName = `service/${quote}/${crypto.randomUUID()}.${extensions[evidence.type]}`;
              setIssue("");
              setBusy(true);
              try {
                const upload = await supabase.storage
                  .from(bucket)
                  .upload(objectName, evidence, { contentType: evidence.type });
                if (upload.error) {
                  setIssue(
                    "Could not upload proof. Your selected image is still available to retry.",
                  );
                  return;
                }
                const result = await supabase.rpc("submit_concierge_service_proof", {
                  quote,
                  transaction_reference: ref,
                  screenshot: objectName,
                });
                if (result.error) {
                  await supabase.storage.from(bucket).remove([objectName]);
                  setIssue(
                    "Could not submit the receipt. Check the transaction reference or reload if a receipt is already pending.",
                  );
                } else {
                  setEvidence(undefined);
                  reload((current) => current + 1);
                  onChanged?.();
                }
              } catch {
                setIssue(
                  "The connection was interrupted. Refresh to check whether the receipt was saved.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="block space-y-1 text-sm">
              <span>Transaction reference</span>
              <Input name="reference" required pattern="[A-Za-z0-9]{8,35}" maxLength={35} />
            </label>
            <label className="block space-y-1 text-sm">
              <span>{evidence ? "Replace proof image" : "Upload proof image"}</span>
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file && extensions[file.type] && file.size <= 5 * 1024 * 1024) {
                    setEvidence(file);
                    setIssue("");
                  } else if (file) setIssue("Choose a PNG, JPEG or WebP image up to 5 MB.");
                }}
              />
            </label>
            {preview && (
              <img
                alt="Selected evidence preview"
                src={preview}
                className="max-h-40 rounded-md object-contain"
              />
            )}
            <Button disabled={busy || !evidence}>Submit for verification</Button>
          </form>
        </>
      )}
      {admin && payment.state === "pending" && payment.id && (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!payment.id || busy) return;
            const form = new FormData(event.currentTarget);
            const received = form.get("decision") === "verified";
            if (received && (!savedProof || !form.has("actual"))) {
              setIssue("Review the image and confirm actual receipt before approving.");
              return;
            }
            setBusy(true);
            setIssue("");
            try {
              const result = await supabase.rpc("review_concierge_service_receipt", {
                receipt: payment.id,
                received,
                actual_amount: received
                  ? Math.round(Number(form.get("actual_amount")) * 100)
                  : null,
                actual_reference: received ? String(form.get("actual_reference") ?? "") : null,
                note: String(form.get("notes")),
              });
              if (result.error)
                setIssue("Could not save. Match the amount and reference to the actual receipt.");
              else {
                reload((current) => current + 1);
                onChanged?.();
              }
            } catch {
              setIssue("The connection was interrupted. Refresh to check the review.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block space-y-1 text-sm">
            <span>Receipt decision</span>
            <select name="decision" className="block rounded-md border bg-background px-3">
              <option value="rejected">Request corrected evidence</option>
              <option value="verified">Verify actual receipt</option>
            </select>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span>Amount actually received (₹, if verified)</span>
              <Input name="actual_amount" type="number" min="0" step="0.01" />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Actual reference (if verified)</span>
              <Input name="actual_reference" />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input name="actual" type="checkbox" className="mt-1" />I checked the actual funds
            received, including the amount and reference.
          </label>
          <label className="block space-y-1 text-sm">
            <span>Verification or correction note</span>
            <Textarea name="notes" rows={2} minLength={5} maxLength={1000} required />
          </label>
          <Button disabled={busy}>Save receipt decision</Button>
        </form>
      )}
    </section>
  );
}
