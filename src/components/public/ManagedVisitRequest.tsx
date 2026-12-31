import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarCheck } from "lucide-react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type PropertyChoice = { id: string; title: string; locality: string };
const previewSchema = z.object({
  status: z.enum(["unverified", "custom_quote", "priced"]),
  fee_paise: z.number().nullable(),
  origin_label: z.string().nullable(),
  stops: z.array(z.object({ id: z.string(), distance_km: z.number().nullable() })),
});
const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

export function ManagedVisitRequest({
  choices,
  trigger,
}: {
  choices: PropertyChoice[];
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<"loading" | "buyer" | "other" | "error">("loading");
  const [preview, setPreview] = useState<z.infer<typeof previewSchema> | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState("");
  const request = useRef<{ itinerary: string; key: string } | null>(null);
  const itineraryKey = choices.map((property) => property.id).join(",");
  const isTour = choices.length > 1;
  const title = isTour ? "Request a Property Tour" : "Request a site visit";
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setAccount("loading");
    void supabase.rpc("customer_kind").then(({ data, error }) => {
      if (alive) setAccount(error ? "error" : data === "buyer" ? "buyer" : "other");
    });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !itineraryKey) return;
    let alive = true;
    setPreview(null);
    setLoadingPreview(true);
    void (async () => {
      try {
        const { data } = await supabase.rpc("preview_managed_visit", {
          itinerary: itineraryKey.split(","),
        });
        const result = previewSchema.safeParse(data);
        if (alive && result.success) setPreview(result.data);
      } catch {
        // The request can still be sent for manual verification.
      } finally {
        if (alive) setLoadingPreview(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, itineraryKey]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const itinerary = itineraryKey ? itineraryKey.split(",") : [];
    if (busy || itinerary.length < 1 || itinerary.length > 3) return;
    const fields = new FormData(event.currentTarget);
    const date = String(fields.get("date") ?? "");
    const time = String(fields.get("time") ?? "");
    const remarks = String(fields.get("remarks") ?? "");
    const fingerprint = JSON.stringify([itinerary, date, time, remarks]);
    if (request.current?.itinerary !== fingerprint)
      request.current = { itinerary: fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setRequestError("");
    try {
      const { error } = await supabase.rpc("request_managed_visit", {
        itinerary,
        preferred_date: date,
        preferred_time: time,
        request_key: request.current.key,
        remarks,
      });
      if (error) {
        setRequestError(
          error.message === "Requested time falls outside the visit booking window"
            ? "Choose a preferred date and time within Nimra’s booking window."
            : error.message === "One or more listings are unavailable"
              ? "A selected property is unavailable. Update your selection and try again."
              : "Could not send the request. Please try again.",
        );
        return;
      }
      request.current = null;
      setOpen(false);
      toast.success("Request sent. Follow updates in My Visits.");
    } catch {
      setRequestError("Could not send the request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <CalendarCheck className="size-4" /> {title}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            This is a request. Nimra will coordinate access and send you a proposal before your
            visit can be confirmed.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 rounded-xl bg-secondary p-4 text-sm">
          <p className="font-semibold text-primary">Estimated fee</p>
          <p aria-live="polite">
            {loadingPreview
              ? "Checking verified distances…"
              : (() => {
                  const estimate = preview;
                  return estimate?.status === "priced" && estimate.fee_paise != null
                    ? estimate.fee_paise === 0
                      ? "Free"
                      : money.format(estimate.fee_paise / 100)
                    : "Nimra will confirm your quote.";
                })()}
          </p>
          <p className="text-muted-foreground">
            {isTour
              ? "One fee for the entire tour, based on the farthest property by verified one-way driving distance."
              : "Based on the verified one-way driving distance from Nimra’s service origin."}
          </p>
          {preview?.origin_label && (
            <p className="text-muted-foreground">Origin: {preview.origin_label}</p>
          )}
          {choices.length ? (
            <ul className="divide-y">
              {choices.map((property) => {
                const distance = preview?.stops.find(
                  (stop) => stop.id === property.id,
                )?.distance_km;
                return (
                  <li key={property.id} className="flex flex-wrap justify-between gap-1 py-2">
                    <span>
                      {property.title} · {property.locality}
                    </span>
                    <span className="text-muted-foreground">
                      {distance == null
                        ? "Distance pending"
                        : `${distance.toLocaleString("en-IN")} km`}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <p>
            No payment is due now. Eligible visit fees count toward brokerage on a successful deal
            through Nimra. You can review the proposal or ask for a change before booking.
          </p>
        </div>
        {account === "loading" && <p role="status">Checking your account…</p>}
        {account === "error" && (
          <p role="alert">Could not check your account. Reopen this form to retry.</p>
        )}
        {account === "other" && (
          <Button asChild>
            <Link
              to="/buyer/login"
              search={{ returnTo: window.location.pathname + window.location.search }}
            >
              Sign in as a Seeker
            </Link>
          </Button>
        )}
        {account === "buyer" && (
          <form className="space-y-4" onSubmit={submit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span>Preferred date</span>
                <Input type="date" name="date" min={today} required />
              </label>
              <label className="space-y-1 text-sm">
                <span>Preferred time (IST)</span>
                <Input type="time" name="time" required />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span>Additional instructions (optional)</span>
              <Textarea name="remarks" rows={2} maxLength={1000} />
            </label>
            {requestError && (
              <p role="alert" className="text-sm text-destructive">
                {requestError}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy || !itineraryKey}>
              {busy ? "Sending…" : title}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
