import { uploadOwnerReviewPhoto } from "@/lib/owner-review.functions";
import { Input } from "@/components/ui/input";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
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
  const [photoStatus, setPhotoStatus] = useState<{ error: boolean; text: string }>();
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
            {review.status === "awaiting_owner" && secret && (
              <form
                className="space-y-3 rounded-lg border bg-card p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (uploading || busy) return;
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  data.set("review", reviewId);
                  data.set("token", secret);
                  setUploading(true);
                  setPhotoStatus(undefined);
                  try {
                    const result = await uploadOwnerReviewPhoto({ data });
                    form.reset();
                    setPhotoStatus({
                      error: false,
                      text: `Photo added privately to this draft (${result.count} of 8).`,
                    });
                  } catch {
                    setPhotoStatus({
                      error: true,
                      text: "Could not add this photo. Use a JPEG, PNG or WebP up to 4 MB and check that this is the latest review.",
                    });
                  } finally {
                    setUploading(false);
                  }
                }}
              >
                <h2 className="font-semibold text-primary">Add a photo to your draft</h2>
                <label className="block space-y-1 text-sm">
                  <span>Property photo</span>
                  <Input
                    name="photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    disabled={uploading || busy}
                  />
                </label>
                {photoStatus && (
                  <p role={photoStatus.error ? "alert" : "status"} className="text-sm">
                    {photoStatus.text}
                  </p>
                )}
                <Button type="submit" variant="outline" disabled={uploading || busy}>
                  {uploading ? "Adding photo…" : "Add photo"}
                </Button>
              </form>
            )}
            {review.status !== "awaiting_owner" ? (
              <p role="status">
                {review.status === "approved"
                  ? "Permission recorded. Nimra will review the listing before publishing."
                  : "Corrections sent. Nimra will prepare an updated draft."}
              </p>
            ) : (
              <form
                className="space-y-3 rounded-lg border bg-card p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (busy || uploading) return;
                  const data = new FormData(event.currentTarget);
                  const response = String(data.get("response"));
                  if (response === "approved" && !data.has("permission")) {
                    setError("Confirm permission for Nimra to publish this draft.");
                    return;
                  }
                  setBusy(true);
                  setError("");
                  try {
                    const { error: failure } = await supabase.rpc(
                      "respond_concierge_listing_review",
                      {
                        review: reviewId,
                        token: secret,
                        response,
                        corrections: String(data.get("corrections") ?? ""),
                      },
                    );
                    if (failure)
                      setError(
                        "Could not save your response. Check that this is the latest review.",
                      );
                    else setReview({ ...review, status: response });
                  } catch {
                    setError("Could not save your response. Try again.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label className="block space-y-1 text-sm">
                  <span>Your response</span>
                  <select name="response" className="w-full rounded-md border bg-background px-3">
                    <option value="changes_requested">Request corrections</option>
                    <option value="approved">Approve this draft</option>
                  </select>
                </label>
                <label className="block space-y-1 text-sm">
                  <span>Corrections (if requested)</span>
                  <Textarea rows={3} maxLength={2000} name="corrections" />
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input name="permission" type="checkbox" className="mt-1" />
                  If approving, I confirm I have authority to list this property and give Nimra
                  permission to publish the details shown.
                </label>
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <Button disabled={busy || uploading}>{busy ? "Saving…" : "Save response"}</Button>
              </form>
            )}
          </>
        )}
      </main>
    </PublicLayout>
  );
}
