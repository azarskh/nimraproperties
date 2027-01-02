import { OwnerReviewMedia } from "@/components/property/OwnerReviewMedia";
import { Input } from "@/components/ui/input";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";
import { PublicLayout } from "@/components/public/PublicLayout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const reviewSchema = z.object({
  status: z.string(),
  listing: z.object({
    title: z.string(),
    locality: z.string(),
    property_type: z.string(),
    price: z.number(),
    purpose: z.string(),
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
  }),
});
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
  const [review, setReview] = useState<z.infer<typeof reviewSchema> | null>();
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [responseChoice, setResponseChoice] = useState<"approved" | "changes_requested" | "">("");
  useEffect(() => {
    if (visualPreview || !z.string().uuid().safeParse(reviewId).success) return;
    let relevant = true;
    const fragment = window.location.hash.slice(1);
    const token = /^[0-9a-f]{64}$/.test(fragment) ? fragment : null;
    setSecret(token);
    void supabase.rpc("open_concierge_listing_review", { review: reviewId, token }).then(
      ({ data }) => {
        if (!relevant) return;
        const result = reviewSchema.safeParse(data);
        setReview(result.success ? result.data : null);
      },
      () => {
        if (relevant) setReview(null);
      },
    );
    return () => {
      relevant = false;
    };
  }, [reviewId]);
  const listing = review?.listing;
  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Review your listing draft</h1>
        <p className="text-sm text-muted-foreground">
          This is your private property review link, not your account setup link. Check the details
          and photos, then choose whether to approve or request corrections. Nimra will review your
          response before publishing.
        </p>
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : review === null || !z.string().uuid().safeParse(reviewId).success ? (
          <p role="alert">
            This review has expired or the draft changed. Ask Nimra for the latest review link.
          </p>
        ) : !listing || !review ? (
          <p role="status">Loading the listing…</p>
        ) : (
          <>
            <section className="space-y-2 rounded-lg border bg-card p-4">
              <p className="text-xs font-medium text-muted-foreground">
                1. Check your property details
              </p>
              <h2 className="text-xl font-semibold text-primary">{listing.title}</h2>
              <p>
                {[listing.locality, listing.property_type, listing.bhk].filter(Boolean).join(" · ")}
              </p>
              <p>
                {listing.purpose === "sell"
                  ? "For sale"
                  : listing.purpose === "lease"
                    ? "For lease"
                    : "For rent"}{" "}
                ·{" "}
                {listing.price > 0
                  ? "₹" + listing.price.toLocaleString("en-IN")
                  : "Asking price pending"}
              </p>
              <p>
                {[
                  listing.carpet_area ? listing.carpet_area + " sq. ft. carpet area" : null,
                  listing.builtup_area ? listing.builtup_area + " sq. ft. built-up" : null,
                  listing.furnishing,
                  listing.parking,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {listing.description && (
                <p className="whitespace-pre-wrap break-words text-sm">{listing.description}</p>
              )}
              {listing.amenities.length > 0 && (
                <p className="text-sm">{listing.amenities.join(", ")}</p>
              )}
            </section>
            <OwnerReviewMedia
              review={reviewId}
              token={secret}
              editable={Boolean(secret) && review.status === "awaiting_owner" && !busy}
              onBusy={setUploading}
            />
            {!secret && review.status === "awaiting_owner" ? (
              <p className="rounded-lg border bg-card p-4 text-sm">
                Read-only preview. The Owner uses their private draft link to send an approval or
                corrections.
              </p>
            ) : review.status !== "awaiting_owner" ? (
              <p role="status">
                {review.status === "approved"
                  ? "Permission recorded. Nimra will review the listing before publishing."
                  : "Corrections saved to this listing draft. Nimra will review them before publishing."}
              </p>
            ) : (
              <form
                className="space-y-3 rounded-lg border bg-card p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (busy || uploading) return;
                  const data = new FormData(event.currentTarget);
                  const edits: Record<string, Json> = {};
                  for (const key of [
                    "title",
                    "locality",
                    "description",
                    "bhk",
                    "furnishing",
                    "parking",
                    "possession_status",
                  ] as const) {
                    const next = String(data.get(key) ?? "").trim() || null;
                    if (next !== (listing[key] || null)) edits[key] = next;
                  }
                  for (const key of [
                    "price",
                    "carpet_area",
                    "builtup_area",
                    "maintenance",
                    "deposit",
                  ] as const) {
                    const value = String(data.get(key) ?? "").trim();
                    const next = value ? Number(value) : null;
                    if (next !== listing[key]) edits[key] = next;
                  }
                  const amenities = String(data.get("amenities") ?? "")
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean);
                  if (JSON.stringify(amenities) !== JSON.stringify(listing.amenities))
                    edits["amenities"] = amenities;
                  const changed = Object.keys(edits).length > 0;
                  if (changed && responseChoice === "approved") {
                    setError(
                      "You have changed property details. Choose Request corrections so Nimra can review the updated draft.",
                    );
                    return;
                  }
                  const response = changed ? "changes_requested" : responseChoice;
                  if (!response) {
                    setError("Choose whether to approve the draft or request corrections.");
                    return;
                  }
                  if (
                    !changed &&
                    response === "changes_requested" &&
                    String(data.get("corrections") ?? "").trim().length < 5
                  ) {
                    setError("Please tell us what needs correcting.");
                    return;
                  }
                  if (response === "approved" && !data.has("permission")) {
                    setError("Confirm permission for Nimra to publish this draft.");
                    return;
                  }
                  setBusy(true);
                  setError("");
                  try {
                    const result = changed
                      ? await supabase.rpc("edit_concierge_listing_review", {
                          review: reviewId,
                          token: secret,
                          patch: edits,
                          notes: String(data.get("corrections") ?? "").slice(0, 1000),
                        })
                      : await supabase.rpc("respond_concierge_listing_review", {
                          review: reviewId,
                          token: secret,
                          response,
                          corrections: String(data.get("corrections") ?? ""),
                        });
                    if (result.error)
                      setError(
                        "Could not save your response. Check that this is the latest review.",
                      );
                    else {
                      const refreshed = await supabase.rpc("open_concierge_listing_review", {
                        review: reviewId,
                        token: secret,
                      });
                      const parsed = reviewSchema.safeParse(refreshed.data);
                      setReview(parsed.success ? parsed.data : { ...review, status: response });
                    }
                  } catch {
                    setError("Could not save your response. Try again.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <h2 className="font-semibold text-primary">
                  3. Confirm details and send your response
                </h2>
                <p className="text-sm text-muted-foreground">
                  These are the details Nimra saved for you. Any edits are saved to the same private
                  draft for Admin review, not a new listing. To change category, property type or
                  sale/rental purpose, add a note.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["Title", "title", 120],
                      ["Locality", "locality", 150],
                      ["Configuration", "bhk", 150],
                      ["Furnishing", "furnishing", 150],
                      ["Parking", "parking", 150],
                      ["Possession", "possession_status", 150],
                    ] as const
                  ).map(([label, key, max]) => (
                    <label key={key} className="block space-y-1 text-sm">
                      <span>{label}</span>
                      <Input
                        name={key}
                        defaultValue={listing[key] ?? ""}
                        maxLength={max}
                        required={key === "title" || key === "locality"}
                      />
                    </label>
                  ))}
                  {(
                    [
                      ["Asking price (₹)", "price"],
                      ["Carpet area (sq ft)", "carpet_area"],
                      ["Built-up area (sq ft)", "builtup_area"],
                      ["Maintenance (₹)", "maintenance"],
                      ["Deposit (₹)", "deposit"],
                    ] as const
                  ).map(([label, key]) => (
                    <label key={key} className="block space-y-1 text-sm">
                      <span>{label}</span>
                      <Input
                        type="number"
                        name={key}
                        min={0}
                        max={100000000000}
                        step="any"
                        defaultValue={listing[key] ?? ""}
                        required={key === "price"}
                      />
                    </label>
                  ))}
                </div>
                <label className="block space-y-1 text-sm">
                  <span>Description</span>
                  <Textarea
                    name="description"
                    defaultValue={listing.description ?? ""}
                    maxLength={3000}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span>Amenities (one per line)</span>
                  <Textarea
                    name="amenities"
                    defaultValue={listing.amenities.join("\n")}
                    maxLength={3000}
                  />
                </label>
                <p className="text-xs text-muted-foreground">
                  If you edit a field, choose Request corrections so Nimra can review it and send
                  you an updated draft.
                </p>
                <fieldset className="space-y-2 rounded-lg border p-3">
                  <legend className="px-1 font-medium text-primary">
                    What would you like to do?
                  </legend>
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="response"
                      value="approved"
                      checked={responseChoice === "approved"}
                      onChange={() => setResponseChoice("approved")}
                      className="mt-1"
                    />{" "}
                    <span>
                      Approve the listing as shown{" "}
                      <small className="block text-muted-foreground">
                        The details and photos are correct. Nimra may review and publish them.
                      </small>
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="response"
                      value="changes_requested"
                      checked={responseChoice === "changes_requested"}
                      onChange={() => setResponseChoice("changes_requested")}
                      className="mt-1"
                    />{" "}
                    <span>
                      Request corrections{" "}
                      <small className="block text-muted-foreground">
                        Edit the fields above or tell Nimra what needs changing. A revised draft
                        will be reviewed again.
                      </small>
                    </span>
                  </label>
                </fieldset>
                {responseChoice === "changes_requested" && (
                  <label className="block space-y-1 text-sm">
                    <span>What needs correcting?</span>
                    <Textarea rows={3} maxLength={1000} name="corrections" />
                  </label>
                )}
                {responseChoice === "approved" && (
                  <label className="flex items-start gap-2 text-sm">
                    <input name="permission" type="checkbox" className="mt-1" />I have authority to
                    list this property and give Nimra permission to publish the details and photos
                    shown.
                  </label>
                )}
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <Button disabled={busy || uploading || !responseChoice}>
                  {busy ? "Saving…" : "Save response"}
                </Button>
              </form>
            )}
          </>
        )}
      </main>
    </PublicLayout>
  );
}
