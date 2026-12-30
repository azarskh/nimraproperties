import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarCheck } from "lucide-react";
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

export function ManagedVisitRequest({
  propertyId,
  choices,
  trigger,
}: {
  propertyId?: string;
  choices?: PropertyChoice[];
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<"loading" | "buyer" | "other" | "error">("loading");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState("");
  const request = useRef<{ itinerary: string; key: string } | null>(null);
  const isTour = Boolean(choices);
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

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const available = new Set(choices?.map((property) => property.id));
    const itinerary = propertyId ? [propertyId] : selected.filter((id) => available.has(id));
    if (busy || itinerary.length < (isTour ? 2 : 1) || itinerary.length > 3) return;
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
      setSelected([]);
      setOpen(false);
      toast.success("Request sent. Follow updates in My Visits.");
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
            Nimra coordinates access and shares a proposed time and the exact charge for you to
            review.
          </DialogDescription>
        </DialogHeader>
        {account === "loading" && <p role="status">Checking your account…</p>}
        {account === "error" && (
          <p role="alert">Could not check your account. Reopen this form to retry.</p>
        )}
        {account === "other" && (
          <Button asChild>
            <Link to="/buyer/login" search={{ returnTo: window.location.pathname }}>
              Sign in as a Seeker
            </Link>
          </Button>
        )}
        {account === "buyer" && (
          <form className="space-y-4" onSubmit={submit}>
            {choices && (
              <fieldset className="space-y-2">
                <legend className="font-medium">Choose two or three nearby properties</legend>
                <p className="text-sm text-muted-foreground">{selected.length} of 3 selected</p>
                {choices.map((property) => (
                  <label key={property.id} className="flex items-start gap-3 rounded border p-2">
                    <input
                      className="mt-1"
                      type="checkbox"
                      checked={selected.includes(property.id)}
                      disabled={busy || (selected.length >= 3 && !selected.includes(property.id))}
                      onChange={(event) =>
                        setSelected((ids) =>
                          event.target.checked
                            ? [...ids, property.id]
                            : ids.filter((id) => id !== property.id),
                        )
                      }
                    />
                    <span>
                      {property.title} · {property.locality}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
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
            <Button
              type="submit"
              className="w-full"
              disabled={busy || (isTour && selected.length < 2)}
            >
              {busy ? "Sending…" : title}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
