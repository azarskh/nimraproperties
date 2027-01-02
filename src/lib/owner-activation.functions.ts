import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { visualPreview } from "@/lib/visual-preview";

export const createInvitedOwner = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        invite: z.string().uuid(),
        token: z.string().regex(/^[0-9a-f]{64}$/),
        email: z.string().trim().toLowerCase().email().max(254),
        password: z
          .string()
          .min(8)
          .max(72)
          .refine((value) => Boolean(value.trim())),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    if (visualPreview) throw new Error("Account setup is disabled in this preview.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { invite, token, email, password } = data;
    const allowed = await supabaseAdmin.rpc("owner_account_invite_available", {
      invite,
      token,
      email,
    });
    if (allowed.error || !allowed.data) return { done: false };
    const user = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { nimra_owner_invite: invite },
    });
    return { done: !user.error && Boolean(user.data.user) };
  });

export const prepareOwnerRecovery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ target: z.string().uuid(), verified: z.literal(true) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc("is_admin");
    if (!admin) throw new Error("Administrator required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [user, seller, seeker, roles, active, release] = await Promise.all([
      supabaseAdmin.auth.admin.getUserById(data.target),
      supabaseAdmin
        .from("seller_profiles")
        .select("user_id")
        .eq("user_id", data.target)
        .maybeSingle(),
      supabaseAdmin
        .from("buyer_profiles")
        .select("user_id")
        .eq("user_id", data.target)
        .maybeSingle(),
      supabaseAdmin.from("user_roles").select("user_id").eq("user_id", data.target),
      supabaseAdmin.rpc("owner_account_active", { account: data.target }),
      (context.supabase as unknown as { rpc(name: "customer_access"): Promise<{ data: unknown; error: unknown }> }).rpc("customer_access"),
    ]);
    const account = user.data.user;
    // Dual Owner recovery is permitted only after the database release gate is enabled.
    // The recovery link changes the shared sign-in; preserve both profiles and existing UID.
    const dualEnabled =
      !release.error &&
      typeof release.data === "object" &&
      release.data !== null &&
      !Array.isArray(release.data) &&
      "dual_enabled" in release.data && release.data.dual_enabled === true;
    if (
      active.error ||
      active.data !== true ||
      user.error ||
      seller.error ||
      seeker.error ||
      roles.error ||
      !seller.data ||
      (seeker.data && !dualEnabled) ||
      roles.data?.length ||
      !account?.email
    )
      throw new Error("Owner account recovery is unavailable.");
    const result = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: account.email,
    });
    if (result.error || result.data.user.id !== data.target || !result.data.properties.hashed_token)
      throw new Error("Could not prepare the recovery link.");
    return { token: result.data.properties.hashed_token };
  });
