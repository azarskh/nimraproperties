import { customerRoleFor } from "@/lib/customer-access";
import { TermsConsent } from "@/components/TermsConsent";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { recordSharedFormOpen } from "@/lib/shared-form-tracking";
import { OwnerIntakeProgress } from "@/components/property/OwnerIntakeProgress";
import { ownerIntakeSteps } from "@/lib/owner-intake";
import { LocalityInput } from "@/components/property/LocalityInput";
import { ListingTypeChoice, type ListingChoice } from "@/components/property/ListingTypeChoice";
import {
  OwnerDocumentation,
  PrivateLocationFields,
} from "@/components/property/OwnerDocumentation";
import { OwnerReviewMedia } from "@/components/property/OwnerReviewMedia";
import { AmenitySelector } from "@/components/property/AmenitySelector";
import { AmenityDisplay } from "@/components/property/AmenityDisplay";
import { Eye, CheckCircle2 } from "lucide-react";
import { BuiltArea, ListingTerms } from "@/components/property/ListingTerms";
import { Input } from "@/components/ui/input";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import { PublicLayout } from "@/components/public/PublicLayout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PURPOSES } from "@/lib/constants";
import { areaError, readTerms, termsPayload } from "@/lib/listing-terms";

const optionalText = z.string().nullable().optional();
const optionalNumber = z.number().nullable().optional();
const landmarkSchema = z.object({ name: z.string(), distance: z.string() });
const reviewSchema = z.object({
  status: z.string(),
  revision: z.number().int().positive(),
  listing: z.object({
    title: z.string(),
    locality: z.string(),
    property_type: z.string(),
    price: z.number(),
    purpose: z.string(),
    category: z.string().optional(),
    city: z.string().optional(),
    address: optionalText,
    project_name: optionalText,
    landmarks: z.array(landmarkSchema).optional(),
    bhk: z.string().nullable(),
    description: z.string().nullable(),
    furnishing: z.string().nullable(),
    parking: z.string().nullable(),
    carpet_area: z.number().nullable(),
    builtup_area: z.number().nullable(),
    amenities: z.string().array(),
    maintenance: z.number().nullable(),
    deposit: z.number().nullable(),
    possession_status: z.string().nullable(),
    facing: optionalText,
    floor_number: optionalNumber,
    total_floors: optionalNumber,
    property_age: optionalText,
    price_negotiable: z.boolean().optional(),
    negotiated_price: optionalNumber,
    listing_terms: z.unknown().optional(),
    visit_availability: z.unknown().optional(),
    private_pricing: z
      .object({ minimum: optionalNumber, owner_intake: z.unknown().optional() })
      .nullable()
      .optional(),
  }),
});
type Review = z.infer<typeof reviewSchema>;
type Listing = Review["listing"];

export const Route = createFileRoute("/listing-review/$reviewId")({
  head: () => ({
    meta: [
      { title: "Review your draft | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ListingReview,
});

function ListingReview() {
  const { reviewId } = Route.useParams();
  const [review, setReview] = useState<Review | null>();
  const [secret, setSecret] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  useEffect(() => {
    if (visualPreview || !z.string().uuid().safeParse(reviewId).success) return;
    let relevant = true;
    const fragment = window.location.hash.slice(1);
    const token = /^[0-9a-f]{64}$/.test(fragment) ? fragment : null;
    setSecret(token);
    void Promise.all([
      supabase.rpc("open_concierge_listing_review", { review: reviewId, token }),
      supabase.auth.getSession().then(async ({ data, error }) => {
        if (error) return { data: null, error };
        if (!data.session) return { data: "guest", error: null };
        return customerRoleFor("seller");
      }),
    ]).then(
      ([result, role]) => {
        if (!relevant) return;
        const parsed = reviewSchema.safeParse(result.data);
        if (parsed.success) recordSharedFormOpen("owner_review", reviewId, token);
        setReview(parsed.success ? parsed.data : null);
        setCanEdit(
          parsed.success &&
            !role.error &&
            (role.data === "seller" ||
              (Boolean(token) && role.data !== "admin" && role.data !== "locked")),
        );
      },
      () => {
        if (relevant) setReview(null);
      },
    );
    return () => {
      relevant = false;
    };
  }, [reviewId]);
  return (
    <PublicLayout>
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">
          {review && !canEdit ? "Draft listing preview" : "Review your listing draft"}
        </h1>
        {review && !canEdit ? (
          <div className="rounded-lg border border-primary/20 bg-secondary/30 p-4">
            <p className="flex items-center gap-2 font-semibold text-primary">
              <Eye className="h-5 w-5" aria-hidden="true" /> Read-only preview
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              You are viewing the saved draft, not editing it. The Owner can open their private
              review link without an account to make corrections and submit it for Nimra approval.
              Do not share this preview address.
            </p>
          </div>
        ) : review && review.status !== "awaiting_owner" ? (
          <div role="status" className="rounded-lg border bg-secondary/30 p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-primary">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Response received
            </p>
            <p className="mt-1">
              {review.status === "approved"
                ? "Your draft has been submitted to Nimra for review. Nothing is published until Nimra approves it."
                : "Your request for corrections has been sent to Nimra. We will review it and let you know what happens next."}
            </p>
            {secret && (
              <p className="mt-2">
                To manage your properties and follow reviews from your dashboard, ask Nimra for your
                separate Owner account setup link.
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Check each section, correct any details and review your photos. Submit the updated draft
            to Nimra for approval. You do not need an account and nothing becomes public until Nimra
            reviews it.
          </p>
        )}
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : review === null || !z.string().uuid().safeParse(reviewId).success ? (
          <div className="space-y-2">
            <p role="alert">
              This draft may have been updated. Refresh this same link to see Nimra’s latest
              changes. If it remains unavailable, ask Nimra to update the review or replace it only
              if expired.
            </p>
            <Button type="button" variant="outline" onClick={() => window.location.reload()}>
              Refresh this review
            </Button>
          </div>
        ) : !review ? (
          <p role="status">Loading the listing.</p>
        ) : (
          <ReviewForm
            key={reviewId}
            reviewId={reviewId}
            review={review}
            token={canEdit ? secret : null}
            canEdit={canEdit}
            onSaved={setReview}
          />
        )}
      </main>
    </PublicLayout>
  );
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const selectClass = "h-10 w-full rounded-md border bg-card px-3 text-sm";
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
// Apply only explicit owner edits; keep unrelated existing nested terms and omit untouched defaults.
function updatedObject(original: unknown, before: unknown, after: unknown): Json {
  const prior = object(before),
    next = object(after),
    result = { ...object(original) };
  for (const key of new Set([...Object.keys(prior), ...Object.keys(next)])) {
    if (same(prior[key], next[key])) continue;
    if (!(key in next)) delete result[key];
    else if (
      next[key] &&
      typeof next[key] === "object" &&
      !Array.isArray(next[key]) &&
      prior[key] &&
      typeof prior[key] === "object" &&
      !Array.isArray(prior[key])
    ) {
      result[key] = updatedObject(result[key], prior[key], next[key]);
    } else {
      result[key] = next[key];
    }
  }
  return result as Json;
}

function ReviewForm({
  reviewId,
  review,
  token,
  canEdit,
  onSaved,
}: {
  reviewId: string;
  review: Review;
  token: string | null;
  canEdit: boolean;
  onSaved: (review: Review) => void;
}) {
  const listing: Listing = review.listing;
  const categoryInitial = listing.category ?? "residential";
  const [category, setCategory] = useState(categoryInitial);
  const [city, setCity] = useState(listing.city ?? "Pune");
  const [purpose, setPurpose] = useState(listing.purpose);
  const [type, setType] = useState(listing.property_type);
  const [configuration, setConfiguration] = useState(listing.bhk ?? "");
  const [terms, setTerms] = useState(() => readTerms(listing));
  const [amenities, setAmenities] = useState(listing.amenities);
  const [landmarks, setLandmarks] = useState(listing.landmarks ?? []);
  const [busy, setBusy] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [revision, setRevision] = useState(review.revision);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [step, setStep] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const editable = canEdit && review.status === "awaiting_owner";
  function getPatch(data: FormData): { patch: Record<string, Json>; error?: string } {
    const patch: Record<string, Json> = {};
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const compare = (key: string, value: Json, initial: unknown) => {
      if (!same(value, initial ?? null)) patch[key] = value;
    };
    for (const key of [
      "title",
      "city",
      "locality",
      "address",
      "project_name",
      "description",
      "parking",
    ] as const) {
      if (data.has(key)) compare(key, text(key) || null, listing[key]);
    }
    for (const key of ["price", "carpet_area", "negotiated_price"] as const) {
      if (data.has(key)) compare(key, text(key) ? Number(text(key)) : null, listing[key]);
    }
    if (category !== categoryInitial) patch["category"] = category;
    if (purpose !== listing.purpose) patch["purpose"] = purpose;
    if (type !== listing.property_type) patch["property_type"] = type;
    if (configuration !== (listing.bhk ?? "")) patch["bhk"] = configuration || null;
    if (category === "plot" && category !== categoryInitial) patch["carpet_area"] = null;
    if (!same(amenities, listing.amenities)) patch["amenities"] = amenities;
    const validLandmarks = landmarks
      .map(({ name, distance }) => ({ name: name.trim(), distance: distance.trim() }))
      .filter(({ name, distance }) => name || distance);
    if (validLandmarks.some(({ name, distance }) => !name || !distance))
      return { patch, error: "Enter both the landmark name and distance, or remove that row." };
    if (!same(validLandmarks, listing.landmarks ?? [])) patch["landmarks"] = validLandmarks;
    const before = termsPayload(readTerms(listing), categoryInitial, listing.purpose);
    const after = termsPayload(terms, category, purpose);
    if (!same(before.private_pricing.owner_intake, after.private_pricing.owner_intake)) {
      patch["owner_intake"] = after.private_pricing.owner_intake;
    }
    for (const key of [
      "facing",
      "parking",
      "furnishing",
      "property_age",
      "possession_status",
      "floor_number",
      "total_floors",
      "price_negotiable",
      "maintenance",
      "deposit",
      "builtup_area",
    ] as const) {
      if (!same(before[key], after[key])) patch[key] = after[key];
    }
    if (!same(before.listing_terms, after.listing_terms))
      patch["listing_terms"] = updatedObject(
        listing.listing_terms,
        before.listing_terms,
        after.listing_terms,
      );
    if (!same(before.visit_availability, after.visit_availability))
      patch["visit_availability"] = after.visit_availability as Json;
    if (before.private_pricing.minimum !== after.private_pricing.minimum)
      patch["minimum_price"] = after.private_pricing.minimum;
    if (!text("title") || !text("city") || !text("locality") || !type || !purpose)
      return { patch, error: "Enter the title, city, locality, type and purpose." };
    if (!text("price") || Number(text("price")) < 0)
      return { patch, error: "Enter the asking price." };
    const invalidArea = areaError(terms, category, text("carpet_area"));
    if (invalidArea) return { patch, error: invalidArea };
    if (
      terms.values["floor_number"] &&
      terms.values["total_floors"] &&
      Number(terms.values["floor_number"]) > Number(terms.values["total_floors"])
    )
      return { patch, error: "The floor number cannot exceed the total floors." };
    return { patch };
  }
  function validateStep(index: number) {
    const controls = formRef.current?.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >(
      `[data-review-step="${index}"] input, [data-review-step="${index}"] select, [data-review-step="${index}"] textarea`,
    );
    const invalid = Array.from(controls ?? []).find((control) => !control.checkValidity());
    if (!invalid) return true;
    setStep(index);
    requestAnimationFrame(() => invalid.reportValidity());
    return false;
  }

  async function saveDraft() {
    if (!editable || busy || uploading || !formRef.current || !validateStep(step)) return;
    const { patch, error: invalid } = getPatch(new FormData(formRef.current));
    if (invalid) return setError(invalid);
    setSaved("");
    setError("");
    setBusy(true);
    try {
      const result = await supabase.rpc("save_owner_review_details", {
        review: reviewId,
        token,
        patch,
        expected_revision: revision,
      });
      if (result.error || typeof result.data !== "number") throw Error();
      setRevision(result.data);
      setSaved("Draft saved privately. Submit when ready for Nimra approval.");
    } catch {
      setError("Could not save the draft. If it changed in another tab, refresh the same review.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable || busy || uploading) return;
    if (step < ownerIntakeSteps.length - 1) {
      if (validateStep(step)) setStep(step + 1);
      return;
    }
    for (let index = 0; index < ownerIntakeSteps.length - 1; index++) {
      if (!validateStep(index)) return;
    }
    const values = new FormData(event.currentTarget);
    const notes = String(values.get("notes") ?? "").trim();
    const help = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "help";
    const { patch, error: invalid } = getPatch(values);
    if (help && (Object.keys(patch).length > 0 || notes.length < 5)) {
      setError(
        "To request help without approving, leave the existing fields unchanged and describe what Nimra should correct. To submit your edited fields, use the main submission button.",
      );
      return;
    }
    if (!help && invalid) return void setError(invalid);
    if (!help && !termsAccepted)
      return void setError("Accept the current Nimra terms before submitting.");
    if (!help && !values.has("permission"))
      return void setError("Confirm that Nimra may review and publish these details and photos.");
    setError("");
    setBusy(true);
    try {
      const result = help
        ? await supabase.rpc("respond_concierge_listing_review_versioned", {
            review: reviewId,
            token,
            response: "changes_requested",
            corrections: notes,
            expected_revision: revision,
          })
        : await supabase.rpc("submit_concierge_owner_review_with_terms", {
            terms_version: NIMRA_TERMS_VERSION,
            accepted_terms: termsAccepted,
            review: reviewId,
            token,
            patch,
            notes,
            permission: true,
            expected_revision: revision,
          });
      if (result.error) {
        setError(
          "Could not submit your review. If Nimra or another tab updated the draft, refresh this same link before continuing.",
        );
        return;
      }
      const refreshed = await supabase.rpc("open_concierge_listing_review", {
        review: reviewId,
        token,
      });
      const parsed = reviewSchema.safeParse(refreshed.data);
      onSaved(
        parsed.success
          ? parsed.data
          : { ...review, status: help ? "changes_requested" : "approved" },
      );
    } catch {
      setError("Could not save your response. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form ref={formRef} noValidate onSubmit={submit} className="space-y-4">
      {editable && <OwnerIntakeProgress step={step} onBack={setStep} />}
      <fieldset
        data-review-step="0"
        hidden={editable && step !== 0}
        disabled={!editable || busy}
        className="space-y-4 rounded-lg border bg-card p-4"
      >
        <legend className="px-1 font-semibold text-primary">1. Property basics</legend>
        <p className="text-sm text-muted-foreground">
          {editable
            ? "Update any incorrect basics and location details."
            : "Saved basics and location details."}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm sm:col-span-2">
            Property title
            <Input name="title" defaultValue={listing.title} maxLength={120} required />
          </label>
          <ListingTypeChoice
            value={{
              category: category as ListingChoice["category"],
              property_type: type,
              bhk: configuration,
            }}
            onChange={(choice) => {
              setCategory(choice.category);
              setType(choice.property_type);
              setConfiguration(choice.bhk);
            }}
          />
          <label className="grid gap-1 text-sm">
            Purpose
            <select
              className={selectClass}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            >
              {PURPOSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {category === "commercial" && (
            <label className="grid gap-1 text-sm">
              Layout / configuration (optional)
              <Input
                value={configuration}
                onChange={(event) => setConfiguration(event.target.value)}
                maxLength={100}
              />
            </label>
          )}
          {(["city", "locality", "project_name", "address"] as const).map((key) => (
            <label key={key} className="grid gap-1 text-sm">
              {
                {
                  city: "City",
                  locality: "Locality",
                  project_name: "Project / society name",
                  address: "Private complete address",
                }[key]
              }
              {key === "locality" ? (
                <LocalityInput
                  name={key}
                  city={city}
                  defaultValue={listing[key] ?? ""}
                  maxLength={150}
                  required
                />
              ) : key === "city" ? (
                <Input
                  name={key}
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  maxLength={150}
                  required
                />
              ) : (
                <Input
                  name={key}
                  defaultValue={listing[key] ?? ""}
                  maxLength={key === "address" ? 500 : 150}
                />
              )}
            </label>
          ))}
        </div>
        {editable && <PrivateLocationFields value={terms} onChange={setTerms} />}
      </fieldset>
      <fieldset
        data-review-step="1"
        hidden={editable && step !== 1}
        disabled={!editable || busy}
        className="space-y-4 rounded-lg border bg-card p-4"
      >
        <legend className="px-1 font-semibold text-primary">2. Property details</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {category !== "plot" && (
            <>
              <label className="grid gap-1 text-sm">
                Carpet area (sq ft)
                <Input
                  name="carpet_area"
                  type="number"
                  min={0}
                  step="any"
                  defaultValue={listing.carpet_area ?? ""}
                />
              </label>
              <BuiltArea value={terms} onChange={setTerms} />
            </>
          )}
          <ListingTerms
            category={category}
            purpose={purpose}
            value={terms}
            onChange={setTerms}
            part="specifications"
            ownerReview
          />
        </div>
      </fieldset>
      <fieldset
        data-review-step="2"
        hidden={editable && step !== 2}
        disabled={!editable || busy}
        className="space-y-4 rounded-lg border bg-card p-4"
      >
        <legend className="px-1 font-semibold text-primary">3. Price &amp; availability</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            Asking price (₹)
            <Input
              name="price"
              type="number"
              min={0}
              max={100000000000}
              step="any"
              defaultValue={listing.price}
              required
            />
          </label>
          <label className="grid gap-1 text-sm">
            Negotiated price (₹) — Private
            <Input
              name="negotiated_price"
              type="number"
              min={0}
              max={100000000000}
              step="any"
              defaultValue={listing.negotiated_price ?? ""}
            />
          </label>
          <ListingTerms
            category={category}
            purpose={purpose}
            value={terms}
            onChange={setTerms}
            part="pricing"
            ownerReview
          />
        </div>
      </fieldset>
      <fieldset
        data-review-step="3"
        hidden={editable && step !== 3}
        disabled={!editable || busy}
        className="space-y-4 rounded-lg border bg-card p-4"
      >
        <legend className="px-1 font-semibold text-primary">
          4. Description, landmarks &amp; amenities
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm sm:col-span-2">
            Description
            <Textarea
              name="description"
              rows={5}
              defaultValue={listing.description ?? ""}
              maxLength={3000}
            />
          </label>
          <section className="col-span-full space-y-2">
            <h3 className="font-semibold text-primary">Nearby landmarks</h3>
            {landmarks.map((item, index) => (
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" key={index}>
                <label className="grid gap-1 text-sm">
                  Landmark name
                  <Input
                    value={item.name}
                    maxLength={100}
                    onChange={(e) =>
                      setLandmarks((items) =>
                        items.map((value, i) =>
                          i === index ? { ...value, name: e.target.value } : value,
                        ),
                      )
                    }
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  Distance
                  <Input
                    value={item.distance}
                    maxLength={50}
                    onChange={(e) =>
                      setLandmarks((items) =>
                        items.map((value, i) =>
                          i === index ? { ...value, distance: e.target.value } : value,
                        ),
                      )
                    }
                  />
                </label>
                <Button
                  className="self-end"
                  type="button"
                  variant="outline"
                  onClick={() => setLandmarks((items) => items.filter((_, i) => i !== index))}
                >
                  Remove
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              type="button"
              disabled={landmarks.length >= 20}
              onClick={() => setLandmarks((items) => [...items, { name: "", distance: "" }])}
            >
              Add landmark
            </Button>
          </section>
          <section className="col-span-full space-y-2">
            <h3 className="font-semibold text-primary">Amenities</h3>
            {editable ? (
              <AmenitySelector value={amenities} onChange={setAmenities} />
            ) : (
              <AmenityDisplay selected={amenities} />
            )}
          </section>
        </div>
      </fieldset>
      <div hidden={editable && step !== 3}>
        <OwnerReviewMedia
          review={reviewId}
          token={token}
          editable={editable && !busy}
          onBusy={setUploading}
          revision={revision}
          onRevision={setRevision}
        />
      </div>
      {editable && (
        <fieldset data-review-step="4" hidden={step !== 4} disabled={busy}>
          <OwnerDocumentation
            category={category}
            purpose={purpose}
            value={terms}
            onChange={setTerms}
          />
        </fieldset>
      )}

      {editable ? (
        <section
          data-review-step="5"
          hidden={step !== 5}
          className="space-y-3 rounded-lg border bg-card p-4"
        >
          <h2 className="font-semibold text-primary">6. Review &amp; submit</h2>
          <p className="text-sm text-muted-foreground">
            Your changes and authorization are submitted together. Nimra will review the updated
            draft and publish it if everything is correct.
          </p>
          <label className="grid gap-1 text-sm">
            Anything else Nimra should know? (Optional)
            <Textarea name="notes" maxLength={1000} rows={3} />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1" name="permission" type="checkbox" />{" "}
            <span>
              I have authority to list this property and give Nimra permission to publish these
              updated details and photos after its review.
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <TermsConsent
            checked={termsAccepted}
            onCheckedChange={setTermsAccepted}
            action="submit your property for approval"
            disabled={busy || uploading}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || uploading || !termsAccepted}>
              {busy ? "Submitting…" : "Save changes and submit for Nimra approval"}
            </Button>
            <Button
              type="submit"
              value="help"
              variant="outline"
              formNoValidate
              disabled={busy || uploading}
            >
              Request help without approving
            </Button>
          </div>
        </section>
      ) : null}
      {editable && (
        <div className="space-y-3">
          {step < 5 && error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="text-sm text-muted-foreground">
              {saved}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {step > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep((current) => current - 1)}
              >
                Back
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy || uploading}
              onClick={() => void saveDraft()}
            >
              Save private draft
            </Button>
            {step < 5 && (
              <Button
                type="button"
                onClick={() => {
                  if (validateStep(step)) setStep(step + 1);
                }}
              >
                Continue
              </Button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
