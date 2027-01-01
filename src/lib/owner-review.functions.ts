import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { visualPreview } from "@/lib/visual-preview";

const capability = z.object({
  review: z.string().uuid(),
  token: z.string().regex(/^[0-9a-f]{64}$/),
});

export const uploadOwnerReviewPhoto = createServerFn({ method: "POST" })
  .validator((form: unknown) => {
    if (!(form instanceof FormData)) throw new Error("Select a photo.");
    return form;
  })
  .handler(async ({ data }) => {
    if (visualPreview) throw new Error("Uploads are unavailable in the preview.");
    const { review, token } = capability.parse({
      review: data.get("review"),
      token: data.get("token"),
    });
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

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const allowed = await supabaseAdmin.rpc("can_attach_concierge_review_photo", { review, token });
    if (allowed.error || !allowed.data) throw new Error("This review no longer accepts photos.");
    const path = `concierge-review/${review}/${crypto.randomUUID()}.${format[0]}`;
    const bucket = supabaseAdmin.storage.from("property-photos");
    const uploaded = await bucket.upload(path, file, { contentType: format[1], upsert: false });
    if (uploaded.error) throw new Error("Could not upload the photo. Please try again.");

    const attached = await supabaseAdmin.rpc("attach_concierge_review_photo", {
      review,
      token,
      object_path: path,
    });
    if (attached.error || typeof attached.data !== "number") {
      // Preserve a linked object if the RPC completed but its response was lost.
      const used = await supabaseAdmin.rpc("listing_photo_used", { object_path: path });
      if (!used.error && used.data === false) await bucket.remove([path]);
      throw new Error("Could not attach the photo. Check the current review and try again.");
    }
    return { count: attached.data };
  });
