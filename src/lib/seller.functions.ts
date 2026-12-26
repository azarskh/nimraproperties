import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const resetCustomer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ userId: z.string().uuid(), verified: z.literal(true) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await context.supabase.rpc("is_admin");
    if (role.error || !role.data) throw new Error("Administrator required.");
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    // The insert trigger checks the actor and rejects every staff target.
    const request = await admin
      .from("password_resets")
      .insert({ target: data.userId, verified_by: context.userId })
      .select("id")
      .single();
    if (request.error) throw new Error("Reset unavailable.");
    const { randomBytes } = await import("node:crypto");
    const password = randomBytes(24).toString("base64url") + "!aA2";
    const change = await admin.auth.admin.updateUserById(data.userId, { password });
    if (change.error) {
      await admin
        .from("password_resets")
        .update({ state: "complete" })
        .eq("id", request.data.id)
        .eq("state", "issuing");
      throw new Error("Unable to update password.");
    }
    const audit = await admin
      .from("password_resets")
      .select("state")
      .eq("id", request.data.id)
      .single();
    if (audit.data?.state !== "locked")
      throw new Error("Reset pending. Contact the project owner.");
    return { password };
  });
