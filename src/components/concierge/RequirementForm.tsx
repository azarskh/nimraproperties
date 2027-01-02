import { discoveryTypesByCategory } from "@/lib/property-discovery";
import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BHK_OPTIONS, FURNISHING_OPTIONS } from "@/lib/constants";
import { newConciergeSecret, rememberRequirement, requirementReceipt } from "@/lib/concierge";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const categories = [
  ["residential", "Homes"],
  ["commercial", "Commercial spaces"],
  ["plot", "Plots and land"],
] as const;
const draftKey = "nimra:property-help:draft";

function strings(value: FormDataEntryValue | null) {
  return [
    ...new Set(
      String(value ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ].slice(0, 12);
}

function readCriteria(form: FormData): Criteria {
  const purpose = String(form.get("purpose") ?? "");
  const selected = form.getAll("categories").map(String);
  const types = [...new Set(form.getAll("types").map(String))];
  const categoriesForTypes = categories.filter(([category]) =>
    types.some((type) => propertyTypesFor(category).includes(type)),
  );
  return {
    purpose,
    categories: selected.length ? selected : categoriesForTypes.map(([category]) => category),
    types,
    bhk: !selected.length || selected.includes("residential") ? form.getAll("bhk").map(String) : [],
    localities: strings(form.get("localities")),
    flexible_localities: strings(form.get("flexible")),
    ...Object.fromEntries(
      ["min_price", "max_price", "min_area"].flatMap((key) =>
        form.get(key) ? [[key, Number(form.get(key))]] : [],
      ),
    ),
    ...Object.fromEntries(
      ["available_by", "furnishing", "notes"].flatMap((key) =>
        form.get(key) ? [[key, String(form.get(key))]] : [],
      ),
    ),
  };
}

function propertyTypesFor(category: (typeof categories)[number][0]): readonly string[] {
  return discoveryTypesByCategory[category];
}

export type Criteria = {
  purpose: string;
  categories: string[];
  types: string[];
  bhk: string[];
  localities: string[];
  flexible_localities: string[];
  min_price?: number;
  max_price?: number;
  min_area?: number;
  available_by?: string;
  furnishing?: string;
  notes?: string;
};

export function RequirementForm({
  staff = false,
  selectedCount = 0,
  onSubmitted,
  edit,
  knownContact,
  invitation,
}: {
  staff?: boolean;
  invitation?: { id: string; token: string };
  knownContact?: { id: string; full_name: string; phone: string; email: string | null };
  selectedCount?: number;
  edit?: { id: string; initial: Criteria; secret?: string | null; onSaved: () => void };
  onSubmitted?: (receipt: { id: string; reference: string }, secret: string) => void;
}) {
  const [phone, setPhone] = useState(knownContact?.phone ?? "");
  const [criteria, setCriteria] = useState<Criteria | undefined>(edit?.initial);
  const [selected, setSelected] = useState<string[]>(edit?.initial.categories ?? []);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const contactStep = useRef<HTMLHeadingElement>(null);
  const request = useRef<{ key: string; secret: string } | null>(null);

  useEffect(() => {
    if (staff || edit) return;
    try {
      const stored = sessionStorage.getItem(draftKey);
      if (!stored) return;
      const draft = JSON.parse(stored) as Criteria;
      if (Array.isArray(draft.categories)) {
        setCriteria(draft);
        setSelected(draft.categories);
      }
    } catch {
      // A missing or unsupported draft has no effect on a new request.
    }
  }, [staff, edit]);

  useEffect(() => {
    if (step === 1) contactStep.current?.focus();
  }, [step]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!criteria || busy || visualPreview) return;
    const data = new FormData(event.currentTarget);
    request.current ??= { key: crypto.randomUUID(), secret: newConciergeSecret() };
    const { key, secret } = request.current;
    setBusy(true);
    setError("");
    try {
      const { data: response, error: failure } = invitation
        ? await supabase.rpc("submit_concierge_linked_intake", {
            link: invitation.id,
            token: invitation.token,
            criteria: criteria as Json,
            request_key: key,
            access_secret: secret,
            consent: data.get("consent") === "on",
          })
        : await supabase.rpc("submit_concierge_requirement", {
            request_key: key,
            access_secret: secret,
            form: {
              criteria: criteria as Json,
              ...(staff && knownContact ? { contact_id: knownContact.id } : {}),
              name: String(data.get("name") ?? "").trim(),
              phone: String(data.get("phone") ?? "").trim(),
              email: String(data.get("email") ?? "").trim(),
              consent: data.get("consent") === "on",
              contact_via: String(data.get("contact_via")),
              source: staff ? String(data.get("source")) : "website",
            },
          });
      const receipt = requirementReceipt.safeParse(response);
      if (failure || !receipt.success) {
        setError("We could not save this request. Check your contact details and try again.");
        return;
      }
      if (!staff) {
        rememberRequirement(receipt.data.id, secret);
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          /* Current request is already saved. */
        }
      }
      onSubmitted?.(receipt.data, secret);
    } catch {
      setError("Your connection was interrupted. Try again to check or save the same request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-primary" aria-live="polite">
        {!edit &&
          `Step ${step + 1} of 2 · ${step === 0 ? "Property preferences" : "Contact and permission"}`}
      </p>
      {selectedCount > 0 && (
        <p className="text-sm">
          You selected {selectedCount} {selectedCount === 1 ? "property" : "properties"}. You can
          request a free visit after saving your details.
        </p>
      )}
      {step === 0 ? (
        <form
          key={criteria ? "prefilled" : "new"}
          className="space-y-4"
          onChange={() => {
            if (error) setError("");
          }}
          onSubmit={async (event) => {
            event.preventDefault();
            const next = readCriteria(new FormData(event.currentTarget));
            if (
              next.min_price !== undefined &&
              next.max_price !== undefined &&
              next.min_price > next.max_price
            ) {
              setError("Maximum budget should be at least your minimum budget.");
              return;
            }
            if (edit) {
              if (busy || visualPreview) return;
              setBusy(true);
              setError("");
              try {
                const { error } = await supabase.rpc("update_concierge_criteria", {
                  requirement: edit.id,
                  criteria: next as Json,
                  access_secret: edit.secret ?? null,
                });
                if (error) setError("Could not update this request. Check its current status.");
                else edit.onSaved();
              } catch {
                setError("Could not update this request. Try again.");
              } finally {
                setBusy(false);
              }
              return;
            }
            setCriteria(next);
            setError("");
            setStep(1);
            if (!staff) {
              try {
                sessionStorage.setItem(draftKey, JSON.stringify(next));
              } catch {
                /* Optional draft. */
              }
            }
          }}
        >
          <label className="block space-y-1 text-sm">
            <span>I want to</span>
            <select
              name="purpose"
              defaultValue={criteria?.purpose ?? ""}
              required
              className="w-full rounded-md border bg-background px-3"
            >
              <option value="" disabled>
                Choose Buy, Rent or Lease
              </option>
              <option value="sell">Buy</option>
              <option value="rent">Rent</option>
              <option value="lease">Lease</option>
            </select>
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">
              Categories <span className="text-muted-foreground">(optional)</span>
            </legend>
            <div className="flex flex-wrap gap-3">
              {categories.map(([id, label]) => (
                <label
                  key={id}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3"
                >
                  <input
                    type="checkbox"
                    name="categories"
                    value={id}
                    checked={selected.includes(id)}
                    onChange={(event) => {
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, id]
                          : current.filter((key) => key !== id),
                      );
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span>Preferred localities</span>
              <Input
                name="localities"
                maxLength={180}
                placeholder="For example, Dhanori, Lohegaon"
                defaultValue={criteria?.localities.join(", ")}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>Other areas you would consider</span>
              <Input
                name="flexible"
                maxLength={180}
                placeholder="Optional"
                defaultValue={criteria?.flexible_localities.join(", ")}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>Minimum budget (₹)</span>
              <Input
                name="min_price"
                type="number"
                min={0}
                max={1000000000000}
                placeholder="Any"
                defaultValue={criteria?.min_price}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>Maximum budget (₹)</span>
              <Input
                name="max_price"
                type="number"
                min={0}
                max={1000000000000}
                placeholder="Any"
                defaultValue={criteria?.max_price}
              />
            </label>
          </div>
          <details className="rounded-lg border px-4 py-3">
            <summary className="cursor-pointer font-medium text-primary">
              Add specific preferences
            </summary>
            <div className="mt-3 space-y-4">
              <fieldset>
                <legend className="text-sm font-medium">Property types</legend>
                <div className="mt-1 flex flex-wrap gap-x-4">
                  {[
                    ...new Set([
                      ...categories
                        .filter(([id]) => !selected.length || selected.includes(id))
                        .flatMap(([id]) => propertyTypesFor(id)),
                      ...(criteria?.types ?? []),
                    ]),
                  ].map((type) => (
                    <label key={type} className="inline-flex min-h-9 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="types"
                        value={type}
                        defaultChecked={criteria?.types.includes(type)}
                      />
                      {type}
                    </label>
                  ))}
                </div>
              </fieldset>
              {(!selected.length || selected.includes("residential")) && (
                <fieldset>
                  <legend className="text-sm font-medium">Home configuration</legend>
                  <div className="mt-1 flex flex-wrap gap-x-4">
                    {BHK_OPTIONS.filter((option) => option !== "Not applicable").map((option) => (
                      <label
                        key={option}
                        className="inline-flex min-h-9 items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          name="bhk"
                          value={option}
                          defaultChecked={criteria?.bhk.includes(option)}
                        />
                        {option}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm">
                  <span>Minimum area (sq. ft.)</span>
                  <Input
                    name="min_area"
                    type="number"
                    min={0}
                    max={1000000000}
                    defaultValue={criteria?.min_area}
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span>Move in or take possession by</span>
                  <Input name="available_by" type="date" defaultValue={criteria?.available_by} />
                </label>
                {(!selected.length || selected.includes("residential")) && (
                  <label className="space-y-1 text-sm">
                    <span>Furnishing</span>
                    <select
                      name="furnishing"
                      defaultValue={criteria?.furnishing ?? ""}
                      className="w-full rounded-md border bg-background px-3"
                    >
                      <option value="">Any</option>
                      {FURNISHING_OPTIONS.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <label className="block space-y-1 text-sm">
                <span>Other must-haves</span>
                <Textarea name="notes" rows={3} maxLength={1000} defaultValue={criteria?.notes} />
              </label>
            </div>
          </details>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button disabled={busy || (!!edit && visualPreview)}>
            {edit ? "Save preferences" : "Continue"}
          </Button>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <h2 ref={contactStep} tabIndex={-1} className="font-semibold text-primary">
            {invitation
              ? "Use the contact details already verified by Nimra"
              : "How should Nimra contact you?"}
          </h2>
          {!invitation && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span>Name</span>
                <Input
                  autoComplete={staff ? "off" : "name"}
                  name="name"
                  readOnly={!!knownContact}
                  defaultValue={knownContact?.full_name}
                  minLength={2}
                  maxLength={100}
                  required
                />
              </label>
              <label className="space-y-1 text-sm">
                <span>Mobile number</span>
                <Input
                  autoComplete={staff ? "off" : "tel"}
                  type="tel"
                  name="phone"
                  readOnly={!!knownContact}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="+91 or 10-digit Indian number"
                  maxLength={32}
                  required
                />
              </label>
              {staff && (
                <AdminContactActions
                  phone={phone}
                  path="/property-help"
                  showNumber={false}
                  message="Hello from Nimra Properties. We are preparing your property requirement and will send an update."
                />
              )}
              <label className="space-y-1 text-sm">
                <span>Email (optional)</span>
                <Input
                  name="email"
                  type="email"
                  maxLength={254}
                  readOnly={!!knownContact}
                  defaultValue={knownContact?.email ?? ""}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span>Preferred contact</span>
                <select name="contact_via" className="w-full rounded-md border bg-background px-3">
                  <option value="website">On the website</option>
                  <option value="phone">Phone</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
              </label>
              {staff && (
                <label className="space-y-1 text-sm">
                  <span>Where the request came from</span>
                  <select name="source" className="w-full rounded-md border bg-background px-3">
                    <option value="phone">Phone</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="website">Website</option>
                  </select>
                </label>
              )}
            </div>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1" name="consent" type="checkbox" required />
            {staff
              ? "The Seeker agreed that Nimra can follow up on this request."
              : "Nimra may follow up about this property request."}
          </label>
          {visualPreview && (
            <p role="status" className="text-sm text-muted-foreground">
              {visualPreviewNotice}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setError("");
                setStep(0);
              }}
            >
              Back
            </Button>
            <Button disabled={busy || visualPreview}>
              {busy ? "Saving…" : "Save property request"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
