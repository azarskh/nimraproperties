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
