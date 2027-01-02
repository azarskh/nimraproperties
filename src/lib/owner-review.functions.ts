import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PROPERTY_PHOTO_CATEGORIES } from "@/lib/constants";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { visualPreview } from "@/lib/visual-preview";

const capability = z.object({
  review: z.string().uuid(),
  token: z.string().regex(/^[0-9a-f]{64}$/),
});

function photoForm(input: unknown) {
  if (!(input instanceof FormData)) throw new Error("Select a photo.");
  return input;
}

async function saveReviewPhoto(
  data: FormData,
  review: string,
  token: string | null,
  actor: SupabaseClient<Database>,
) {
  if (visualPreview) throw new Error("Uploads are unavailable in the preview.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const category = z.enum(PROPERTY_PHOTO_CATEGORIES).parse(data.get("category") ?? "Other");
  const expected_revision = z.coerce.number().int().positive().parse(data.get("expected_revision"));
  const file = data.get("photo");
  if (!(file instanceof File) || file.size < 16 || file.size > 4 * 1024 * 1024)
    throw new Error("Choose a JPEG, PNG or WebP up to 4 MB.");

  const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = Array.from(prefix, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const format = signature.startsWith("ffd8ff")
    ? ["jpg", "image/jpeg"]
    : signature.startsWith("89504e470d0a1a0a")
      ? ["png", "image/png"]
      : signature.startsWith("52494646") && signature.endsWith("57454250")
        ? ["webp", "image/webp"]
        : null;
  if (!format || file.type !== format[1]) throw new Error("Use a JPEG, PNG or WebP image.");

  const allowed = await actor.rpc("can_attach_concierge_review_photo", { review, token });
  if (allowed.error || !allowed.data) throw new Error("This review no longer accepts photos.");
  const path = `concierge-review/${review}/${crypto.randomUUID()}.${format[0]}`;
  const bucket = supabaseAdmin.storage.from("property-photos");
  const uploaded = await bucket.upload(path, file, { contentType: format[1], upsert: false });
  if (uploaded.error) throw new Error("Could not upload the photo. Please try again.");

  const attached = await actor.rpc("attach_concierge_review_photo_versioned", {
    review,
    token,
    object_path: path,
    photo_category: category,
    expected_revision,
  });
  const receipt = z
    .object({ count: z.number(), revision: z.number().int().positive() })
    .safeParse(attached.data);
  if (attached.error || !receipt.success) {
    // Preserve a linked object if the RPC completed but its response was lost.
    const used = await supabaseAdmin.rpc("listing_photo_used", { object_path: path });
    if (!used.error && used.data === false) await bucket.remove([path]);
    throw new Error(
      "Could not attach the photo. Refresh the same review link if the draft changed.",
    );
  }
  return receipt.data;
}

export const uploadOwnerReviewPhoto = createServerFn({ method: "POST" })
  .validator(photoForm)
  .handler(async ({ data }) => {
    if (visualPreview) throw new Error("Uploads are unavailable in the preview.");
    const { review, token } = capability.parse({
      review: data.get("review"),
      token: data.get("token"),
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return saveReviewPhoto(data, review, token, supabaseAdmin);
  });

export const uploadAuthenticatedOwnerReviewPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(photoForm)
  .handler(async ({ data, context }) => {
    const review = z.string().uuid().parse(data.get("review"));
    return saveReviewPhoto(data, review, null, context.supabase);
  });

const mediaRows = z.array(
  z.object({ path: z.string(), category: z.enum(PROPERTY_PHOTO_CATEGORIES).catch("Other") }),
);

export const getOwnerReviewPhotos = createServerFn({ method: "POST" })
  .validator((data: unknown) => capability.parse(data))
  .handler(async ({ data }) => {
    if (visualPreview) throw Error("Private photos are not available in preview.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("concierge_review_photo_paths", data);
    const parsed = mediaRows.safeParse(result.data);
    if (result.error || !parsed.success) throw Error("This review is no longer available.");
    const bucket = supabaseAdmin.storage.from("property-photos");
    return Promise.all(
      parsed.data.map(async (photo) => {
        const signed = await bucket.createSignedUrl(photo.path, 600);
        return { ...photo, url: signed.data?.signedUrl ?? "" };
      }),
    );
  });

export const categorizeOwnerReviewPhoto = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    capability
      .extend({
        object_path: z.string().min(1).max(500),
        photo_category: z.enum(PROPERTY_PHOTO_CATEGORIES),
        expected_revision: z.number().int().positive(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    if (visualPreview) throw Error("Private photos are not available in preview.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("categorize_concierge_review_photo_versioned", data);
    if (result.error || typeof result.data !== "number")
      throw Error("Could not update the category. Refresh this same review link.");
    return { saved: true, revision: result.data };
  });

const videoRows = z.array(
  z.object({ path: z.string(), status: z.enum(["pending", "approved"]), duration_ms: z.number() }),
);
async function signedReviewVideos(value: unknown) {
  const parsed = videoRows.safeParse(value);
  if (!parsed.success) throw Error("This review is no longer available.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return Promise.all(
    parsed.data.map(async (row) => {
      const signed = await supabaseAdmin.storage
        .from("property-walkthroughs")
        .createSignedUrl(row.path, 600);
      return {
        status: row.status,
        duration_ms: row.duration_ms,
        url: signed.data?.signedUrl ?? "",
      };
    }),
  );
}
export const getOwnerReviewVideos = createServerFn({ method: "POST" })
  .validator((data: unknown) => capability.parse(data))
  .handler(async ({ data }) => {
    if (visualPreview) throw Error("Private media is unavailable in preview.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("concierge_review_walkthrough_paths", data);
    if (result.error) throw Error("Could not load walkthroughs.");
    return signedReviewVideos(result.data);
  });

export const getAuthenticatedOwnerReviewVideos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => capability.pick({ review: true }).parse(data))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc(
      "authenticated_concierge_review_walkthrough_paths",
      data,
    );
    if (result.error) throw Error("Could not load walkthroughs.");
    return signedReviewVideos(result.data);
  });

export const removeOwnerReviewPhoto = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    capability
      .extend({
        object_path: z.string().min(1).max(500),
        expected_revision: z.number().int().positive(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    if (visualPreview) throw Error("Private media is unavailable in preview.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("remove_concierge_review_photo_versioned", data);
    if (result.error || typeof result.data !== "number")
      throw Error("Could not remove the photo. Refresh this same review link.");
    return { saved: true, revision: result.data };
  });
