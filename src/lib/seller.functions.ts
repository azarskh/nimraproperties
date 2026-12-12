import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const temporaryPasswordSchema = z.object({
  userId: z.string().uuid(),
  password: z.string().min(12).max(128),
});

/** This operation is admin-only and runs on the server with the service-role client. */
export const setSellerTemporaryPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => temporaryPasswordSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !isAdmin) throw new Error("Administrator access required.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: passwordError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      password: data.password,
    });
    if (passwordError) throw new Error("Could not set the temporary password.");

    const { error: profileError } = await supabaseAdmin
      .from("seller_profiles")
      .update({ must_change_password: true })
      .eq("user_id", data.userId);
    if (profileError)
      throw new Error("Password was changed, but the seller flag could not be updated.");

    return { success: true };
  });

