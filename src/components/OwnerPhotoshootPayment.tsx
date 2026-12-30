import { useEffect, useState, type ReactNode } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";

const schema = z.object({
  version: z.string(),
  state: z.string(),
  base_paise: z.number(),
  travel_paise: z.number(),
  note: z.string().nullable(),
  deadline: z.string().nullable(),
  upi_id: z.string().nullable(),
  payee_name: z.string().nullable(),
  qr_object: z.string().nullable(),
  reference: z.string().nullable(),
  booking_reference: z.string().nullable(),
});
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function OwnerPhotoshootPayment({
  appointment,
  appointmentStatus,
  admin,
  onChange,
  legacy,
}: {
  appointment: string;
  appointmentStatus: string;
  admin: boolean;
  onChange: () => void;
  legacy: ReactNode;
}) {
  const [data, setData] = useState<z.infer<typeof schema> | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [revision, reload] = useState(0);
  const [qr, setQr] = useState("");
  useEffect(() => {
    let current = true;
    setQr("");
    void supabase
      .rpc("owner_photoshoot_checkout", { appointment })
      .then(async ({ data, error }) => {
        if (!current) return;
        const parsed = schema.safeParse(data);
        setData(parsed.success ? parsed.data : null);
        setFailed(!!error);
        setLoaded(true);
        if (!admin && parsed.success && parsed.data.qr_object) {
          const result = await supabase.storage
            .from("visit-payment-qr")
            .createSignedUrl(parsed.data.qr_object, 120);
          if (current && result.data) setQr(result.data.signedUrl);
        }
      });
    return () => {
      current = false;
    };
  }, [admin, appointment, revision]);

  async function save(action: () => PromiseLike<{ error: unknown }>, message: string) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await action();
      if (error)
        toast.error(
          "Could not save the photoshoot payment. Check the current quote, schedule and receipt.",
        );
      else {
        toast.success(message);
        reload((value) => value + 1);
        onChange();
      }
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p role="alert">Could not load the photoshoot checkout.</p>;
  if (!data) return loaded ? legacy : null;
  const total = (data.base_paise + data.travel_paise) / 100;
  const upi = new URLSearchParams({
    pa: data.upi_id ?? "",
    pn: data.payee_name ?? "",
    cu: "INR",
    am: total.toFixed(2),
    tn: data.booking_reference ?? "Nimra photography",
  });
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-primary">Photoshoot checkout</h3>
        <StatusBadge status={data.state} />
      </div>
      <p>
        Photography {money.format(data.base_paise / 100)} · Travel{" "}
        {money.format(data.travel_paise / 100)} · Total {money.format(total)}
      </p>
      {data.note && <p className="whitespace-pre-wrap break-words">{data.note}</p>}
      {admin && ["draft", "offered", "rejected"].includes(data.state) && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void save(
              () =>
                supabase.rpc("offer_owner_photoshoot_charge", {
                  appointment,
                  travel: Math.round(Number(fields.get("travel")) * 100),
                  note: String(fields.get("note") ?? ""),
                }),
              "Photoshoot quote sent",
            );
          }}
        >
          <label className="block">
            Travel fee (₹)
            <Input
              name="travel"
              type="number"
              min="0"
              step="0.01"
              required
              defaultValue={data.travel_paise / 100}
            />
          </label>
          <label className="block">
            Quote notes
            <Textarea name="note" maxLength={1000} defaultValue={data.note ?? ""} />
          </label>
          <Button disabled={busy}>Send photoshoot quote</Button>
        </form>
      )}
      {!admin &&
        data.state === "offered" &&
        (["proposed", "awaiting_confirmation"].includes(appointmentStatus) ? (
          <Button
            disabled={busy}
            onClick={() =>
              void save(
                () =>
                  supabase.rpc("accept_owner_photoshoot_charge", {
                    appointment,
                    quote_version: data.version,
                  }),
                "Photoshoot quote accepted",
              )
            }
          >
            Accept quote and view payment details
          </Button>
        ) : (
          <p>Nimra will propose a photoshoot time before checkout.</p>
        ))}
      {!admin && data.upi_id && (
        <>
          <p>
            Payee: {data.payee_name} · {data.upi_id}
          </p>
          {data.deadline && (
            <p>
              Deadline:{" "}
              {new Date(data.deadline).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
            </p>
          )}
          {qr && (
            <img
              src={qr}
              alt="Business UPI QR for the photoshoot"
              className="size-36 rounded border object-contain"
            />
          )}
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href={`upi://pay?${upi}`}>Open UPI app</a>
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (data.upi_id)
                  void navigator.clipboard.writeText(data.upi_id).then(
                    () => toast.success("UPI ID copied"),
                    () => toast.error("Could not copy the UPI ID."),
                  );
              }}
            >
              Copy UPI ID
            </Button>
          </div>
        </>
      )}
      {!admin && ["awaiting_payment", "expired"].includes(data.state) && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void save(
              () =>
                supabase.rpc("submit_owner_photoshoot_payment", {
                  appointment,
                  reference: String(fields.get("reference") ?? ""),
                }),
              "Reference sent for verification",
            );
          }}
        >
          {data.state === "expired" && (
            <p>If you already paid, submit the reference for late payment review.</p>
          )}
          <label className="block">
            Actual UPI reference
            <Input name="reference" required minLength={8} maxLength={35} />
          </label>
          <Button disabled={busy}>Send payment reference</Button>
        </form>
      )}
      {admin && data.state === "pending_verification" && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void save(
              () =>
                supabase.rpc("review_owner_photoshoot_payment", {
                  appointment,
                  received: fields.get("decision") === "received",
                  reference: String(fields.get("reference") ?? ""),
                  note: String(fields.get("note") ?? ""),
                }),
              "Photoshoot receipt reviewed",
            );
          }}
        >
          <label className="block">
            Receipt decision
            <select
              name="decision"
              className="block h-10 w-full rounded border bg-background px-3 pr-9"
              required
              defaultValue=""
            >
              <option value="" disabled>
                Check the actual receipt
              </option>
              <option value="received">Actual receipt verified</option>
              <option value="reject">No matching receipt</option>
            </select>
          </label>
          <label className="block">
            Receipt reference
            <Input name="reference" defaultValue={data.reference ?? ""} maxLength={35} />
          </label>
          <label className="block">
            Verification notes
            <Textarea name="note" required minLength={5} maxLength={1000} />
          </label>
          <Button disabled={busy}>Save receipt decision</Button>
        </form>
      )}
    </section>
  );
}
