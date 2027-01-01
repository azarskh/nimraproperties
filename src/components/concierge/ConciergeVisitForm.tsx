import { useRef, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { visualPreview } from "@/lib/visual-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ConciergeVisitForm({
  requirement,
  collection,
  token,
  secret,
  ids,
  onSaved,
}: {
  requirement: string;
  collection?: string;
  token?: string | null;
  secret?: string | null;
  ids: string[];
  onSaved: () => void;
}) {
  const last = useRef<{ key: string; fingerprint: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || visualPreview || !ids.length || ids.length > 3) return;
    const values = new FormData(event.currentTarget);
    const date = String(values.get("date") ?? "");
    const time = String(values.get("time") ?? "");
    const fingerprint = JSON.stringify([ids, date, time]);
    if (last.current?.fingerprint !== fingerprint)
      last.current = { key: crypto.randomUUID(), fingerprint };
    setBusy(true);
    setError("");
    try {
      const { error: failed } = await supabase.rpc("submit_concierge_visit", {
        requirement,
        collection: collection ?? null,
        token: token ?? null,
        access_secret: secret ?? null,
        itinerary: ids,
        preferred_date: date,
        preferred_time: time,
        request_key: last.current.key,
        contact_confirmed: values.has("contact"),
      });
      if (!failed) onSaved();
      else {
        const known: Record<string, string> = {
          "Requested time falls outside the visit booking window":
            "Choose a date and time within Nimra’s booking window.",
          "One or more listings are unavailable":
            "A selected listing is no longer available. Refresh and update your selection.",
          "This requirement already has an open visit":
            "You already have a visit request open for this search. Check its status before requesting another.",
        };
        setError(
          known[failed.message] ??
            "We could not save this visit. Check the current collection and try again.",
        );
      }
    } catch {
      setError("Your connection was interrupted. Try again to check or save the same request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
      onSubmit={(event) => void submit(event)}
    >
      <div>
        <h2 className="font-semibold text-primary">Request a free guided visit</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Nimra will arrange access and confirm the time. No visit charges, at any distance.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>Preferred date</span>
          <Input name="date" type="date" min={today} required />
        </label>
        <label className="space-y-1 text-sm">
          <span>Preferred time (IST)</span>
          <Input name="time" type="time" required />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input className="mt-1" type="checkbox" name="contact" required />
        Use the contact details for this requirement to arrange the visit.
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button disabled={busy || visualPreview || ids.length === 0}>
        {busy ? "Sending…" : "Send visit request"}
      </Button>
    </form>
  );
}
