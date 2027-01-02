import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const verifyWalkthroughUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((value: unknown) =>
    z
      .object({
        property: z.string().uuid(),
        path: z.string().regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/),
      })
      .parse(value),
  )
  .handler(async ({ data, context }) => {
    if (!data.path.startsWith(context.userId + "/")) throw Error("Upload not available.");
    const allowed = await context.supabase.rpc("can_submit_walkthrough", {
      property: data.property,
    });
    if (allowed.error || !allowed.data) throw Error("Property upload not available.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { walkthroughDuration, walkthroughMaxBytes } = await import("./walkthrough-validation");
    const object = await supabaseAdmin.storage.from("property-walkthroughs").download(data.path);
    if (object.error || !object.data || object.data.size > walkthroughMaxBytes)
      throw Error("Choose an MP4 file up to 50 MB.");
    const duration = walkthroughDuration(await object.data.arrayBuffer());
    const result = await supabaseAdmin.rpc("register_verified_walkthrough", {
      property: data.property,
      actor: context.userId,
      object_path: data.path,
      duration_ms: duration,
      byte_size: object.data.size,
    });
    if (result.error) throw Error("Could not register the walkthrough for review.");
    return result.data;
  });

export const verifyOwnerReviewWalkthrough = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((value: unknown) =>
    z
      .object({
        review: z.string().uuid(),
        path: z.string().regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/),
        expected_revision: z.number().int().positive(),
      })
      .parse(value),
  )
  .handler(async ({ data, context }) => {
    if (!data.path.startsWith(context.userId + "/")) throw Error("Upload not available.");
    const authCall = context.supabase.rpc.bind(context.supabase) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: unknown }>;
    const allowed = await authCall("can_attach_concierge_review_walkthrough", {
      review: data.review,
      expected_revision: data.expected_revision,
    });
    if (allowed.error || allowed.data !== true)
      throw Error("Refresh the current Owner review before uploading.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { walkthroughDuration, walkthroughMaxBytes } = await import("./walkthrough-validation");
    const object = await supabaseAdmin.storage.from("property-walkthroughs").download(data.path);
    if (object.error || !object.data || object.data.size > walkthroughMaxBytes)
      throw Error("Choose an MP4 file up to 50 MB.");
    const duration = walkthroughDuration(await object.data.arrayBuffer());
    const adminCall = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: unknown }>;
    const result = await adminCall("register_verified_review_walkthrough", {
      review: data.review,
      actor: context.userId,
      object_path: data.path,
      duration_ms: duration,
      byte_size: object.data.size,
      expected_revision: data.expected_revision,
    });
    if (result.error || typeof result.data !== "number")
      throw Error("Could not attach the video. Refresh the latest review and retry.");
    return { revision: result.data };
  });
