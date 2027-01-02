import { TermsConsent } from "@/components/TermsConsent";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { newConciergeSecret, requirementReceipt } from "@/lib/concierge";
import { usePublicServices } from "@/lib/public-services";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";

const listingSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  title: z.string(),
  locality: z.string().nullable(),
  status: z.string(),
});
type OwnedListing = z.infer<typeof listingSchema>;

export function ServiceRequestForm({
  initial,
  staff,
  preferredContact,
  initialProperty,
  onSaved,
}: {
  initial?: string;
  staff?: boolean;
  preferredContact?: "whatsapp";
  initialProperty?: string;
  onSaved: (id: string, token: string) => void;
}) {
  const catalogue = usePublicServices().filter(
    (item) => !["promotion", "video"].includes(item.code),
  );
  const [selected, select] = useState<string[]>(
    initial && initial !== "promotion" ? [initial] : [],
  );
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState<"phone" | "whatsapp" | "website">("phone");
  const [contactVia, setContactVia] = useState<"phone" | "whatsapp" | "website">(
    preferredContact ?? (staff ? "phone" : "website"),
  );
  const [busy, setBusy] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ key: string; token: string } | null>(null);
  const [listings, setListings] = useState<OwnedListing[]>([]);
  const [listingId, setListingId] = useState("");
  const [listingsUnavailable, setListingsUnavailable] = useState(false);
  const listing = listings.find((item) => item.id === listingId);

  useEffect(() => {
    if (staff || visualPreview) return;
    let active = true;
    void (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session || !active) return;
        const kind = await supabase.rpc("customer_kind");
        if (kind.error) throw kind.error;
        if (kind.data !== "seller" || !active) return;
        const { data, error } = await supabase.rpc("my_listings");
        if (error) throw error;
        const owned = listingSchema.array().parse(data);
        if (active) {
          const eligible = owned.filter(
            (item) => item.status === "published" && !item.slug.startsWith("demo-"),
          );
          setListings(eligible);
          if (initialProperty && eligible.some((item) => item.id === initialProperty)) {
            setListingId((prior) => prior || initialProperty);
          }
        }
      } catch {
        if (active) setListingsUnavailable(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [staff, initialProperty]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || visualPreview || !selected.length || !termsAccepted) return;
    const form = new FormData(event.currentTarget);
    request.current ??= { key: crypto.randomUUID(), token: newConciergeSecret() };
    setBusy(true);
    setError("");
    try {
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        name: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: unknown }>;
      const { data, error: failed } = await rpc("submit_concierge_services_with_terms", {
        terms_version: NIMRA_TERMS_VERSION,
        accepted_terms: termsAccepted,
        assisted: Boolean(staff),
        request_key: request.current.key,
        access_secret: request.current.token,
        form: {
          name: String(form.get("name") ?? ""),
          phone: String(form.get("phone") ?? ""),
          email: String(form.get("email") ?? ""),
          location: listing
            ? [listing.title, listing.locality].filter(Boolean).join(", ").slice(0, 150)
            : String(form.get("location") ?? ""),
          property_id: listing?.id ?? null,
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
      {staff && (
        <div className="rounded-md border p-3 space-y-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Where did this request come from?</span>
            <select
              className="w-full rounded-md border bg-background px-3"
              name="source"
              value={source}
              onChange={(event) => {
                const next = event.target.value as "phone" | "whatsapp" | "website";
                setSource(next);
                setContactVia(next);
              }}
            >
              <option value="phone">Phone call</option>
              <option value="whatsapp">WhatsApp chat</option>
              <option value="website">Website</option>
            </select>
          </label>
          <p className="text-xs text-muted-foreground">
            Record the customer details and requested services in this form. Saving creates a
            request reference and opens its record; open the WhatsApp acknowledgement from there.
            WhatsApp messages are not automatically synced.
          </p>
        </div>
      )}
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
        {listings.length > 0 && (
          <label className="space-y-1 text-sm">
            <span>Choose a property</span>
            <select
              className="h-10 w-full rounded-md border bg-background px-3"
              value={listingId}
              onChange={(event) => setListingId(event.target.value)}
            >
              <option value="">Enter property details</option>
              {listings.map((item) => (
                <option key={item.id} value={item.id}>
                  {[item.title, item.locality].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
          </label>
        )}
        {listingsUnavailable && (
          <p role="status" className="text-sm text-muted-foreground">
            Your listings could not load. You can enter the property details below.
          </p>
        )}
        <label hidden={Boolean(listing)} className="space-y-1 text-sm">
          <span>Property and locality</span>
          <Input
            name="location"
            minLength={2}
            maxLength={150}
            placeholder="For example, apartment in Dhanori"
            disabled={Boolean(listing)}
            required={!listing}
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
          <Input
            name="phone"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={32}
            required
          />
        </label>
        {staff && (
          <AdminContactActions
            phone={phone}
            path="/request-service"
            showNumber={false}
            message="Hello from Nimra Properties. We are preparing your service request and will send an update."
          />
        )}
        <label className="space-y-1 text-sm">
          <span>Email (optional)</span>
          <Input name="email" type="email" maxLength={254} />
        </label>
        <label className="space-y-1 text-sm">
          <span>Preferred contact</span>
          <select
            className="w-full rounded-md border bg-background px-3"
            name="contact_via"
            value={contactVia}
            onChange={(event) =>
              setContactVia(event.target.value as "phone" | "whatsapp" | "website")
            }
          >
            <option value="website">On the website</option>
            <option value="phone">Phone</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </label>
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
      <TermsConsent
        checked={termsAccepted}
        onCheckedChange={setTermsAccepted}
        action="request services"
        assisted={Boolean(staff)}
        disabled={busy}
      />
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
      <Button disabled={busy || visualPreview || selected.length === 0 || !termsAccepted}>
        {busy ? "Saving…" : staff ? "Save request and open record" : "Request services"}
      </Button>
    </form>
  );
}
