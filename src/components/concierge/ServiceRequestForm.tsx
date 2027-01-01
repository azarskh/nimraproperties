import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { newConciergeSecret, requirementReceipt } from "@/lib/concierge";
import { usePublicServices } from "@/lib/public-services";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";

export function ServiceRequestForm({
  initial,
  staff,
  onSaved,
}: {
  initial?: string;
  staff?: boolean;
  onSaved: (id: string, token: string) => void;
}) {
  const catalogue = usePublicServices().filter(
    (item) => !["promotion", "video"].includes(item.code),
  );
  const [selected, select] = useState<string[]>(
    initial && initial !== "promotion" ? [initial] : [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ key: string; token: string } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || visualPreview || !selected.length) return;
    const form = new FormData(event.currentTarget);
    request.current ??= { key: crypto.randomUUID(), token: newConciergeSecret() };
    setBusy(true);
    setError("");
    try {
      const { data, error: failed } = await supabase.rpc("submit_concierge_services", {
        request_key: request.current.key,
        access_secret: request.current.token,
        form: {
          name: String(form.get("name") ?? ""),
          phone: String(form.get("phone") ?? ""),
          email: String(form.get("email") ?? ""),
          location: String(form.get("location") ?? ""),
          preferred_date: String(form.get("date") ?? ""),
          consent: form.has("consent"),
          contact_via: String(form.get("contact_via")),
          source: staff ? String(form.get("source")) : "website",
          items: selected.map((code) => ({ code, notes: String(form.get("scope_" + code) ?? "") })),
        },
      });
      const receipt = requirementReceipt.safeParse(data);
      if (failed || !receipt.success)
        setError(
          "Could not save. Check your contact details and make sure the selected services are available.",
        );
      else onSaved(receipt.data.id, request.current.token);
    } catch {
      setError("The connection was interrupted. Try again to check or save the same request.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="space-y-5 rounded-xl border bg-card p-4 sm:p-6"
      onSubmit={(event) => void submit(event)}
    >
      <fieldset className="space-y-2">
        <legend className="font-medium text-primary">What do you need help with?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {catalogue.map((item) => (
            <label
              key={item.code}
              className="flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm"
            >
              <input
                type="checkbox"
                checked={selected.includes(item.code)}
                disabled={!selected.includes(item.code) && selected.length >= 8}
                onChange={(event) =>
                  select((current) =>
                    event.target.checked
                      ? [...current, item.code]
                      : current.filter((id) => id !== item.code),
                  )
                }
              />
              {item.title}
            </label>
          ))}
        </div>
      </fieldset>
      {catalogue
        .filter((item) => selected.includes(item.code))
        .map((item) => (
          <label className="block space-y-1 text-sm" key={item.code}>
            <span>{item.title} · What work do you need?</span>
            <Textarea
              name={"scope_" + item.code}
              rows={2}
              required
              minLength={5}
              maxLength={1500}
              placeholder={item.includes}
            />
          </label>
        ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>Property and locality</span>
          <Input
            name="location"
            minLength={2}
            maxLength={150}
            placeholder="For example, apartment in Dhanori"
            required
          />
        </label>
        <label className="space-y-1 text-sm">
          <span>Preferred date (optional)</span>
          <Input name="date" type="date" />
        </label>
        <label className="space-y-1 text-sm">
          <span>Contact name</span>
          <Input name="name" minLength={2} maxLength={100} required />
        </label>
        <label className="space-y-1 text-sm">
          <span>Mobile number</span>
          <Input name="phone" type="tel" maxLength={32} required />
        </label>
        <label className="space-y-1 text-sm">
          <span>Email (optional)</span>
          <Input name="email" type="email" maxLength={254} />
        </label>
        <label className="space-y-1 text-sm">
          <span>Preferred contact</span>
          <select className="w-full rounded-md border bg-background px-3" name="contact_via">
            <option value="website">On the website</option>
            <option value="phone">Phone</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </label>
        {staff && (
          <label className="space-y-1 text-sm">
            <span>Source</span>
            <select className="w-full rounded-md border bg-background px-3" name="source">
              <option value="phone">Phone</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="website">Website</option>
            </select>
          </label>
        )}
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input name="consent" type="checkbox" className="mt-1" required />
        {staff
          ? "The contact agreed that Nimra can follow up."
          : "Nimra may follow up about these services."}
      </label>
      <p className="text-sm text-muted-foreground">
        Nimra will send a separate scope and price for each service. You can review it before
        deciding.
      </p>
      {visualPreview && (
        <p role="status" className="text-sm">
          {visualPreviewNotice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button disabled={busy || visualPreview || selected.length === 0}>
        {busy ? "Saving…" : "Request services"}
      </Button>
    </form>
  );
}
