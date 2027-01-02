import { getCustomerAccess, portalKind, canActivatePortal, rememberCustomerPortal } from "./customer-access";
import { beginCustomerAuthentication, rememberCustomerActivity } from "./customer-inactivity";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { visualPreview, visualPreviewNotice, isolatedReview } from "./visual-preview";
import { CONTACT } from "./constants";

export const phoneField = z
  .string()
  .trim()
  .refine((value) => {
    const digits = value.replace(/[ ()-]/g, "");
    return (
      /^\+?[\d ()-]{10,22}$/.test(value) &&
      (/^(?:\+?91|0)?[6-9]\d{9}$/.test(digits) ||
        (/^\+[1-9]\d{9,14}$/.test(digits) && !digits.startsWith("+91")))
    );
  }, "Enter a valid mobile number, including the country code outside India.");
const emailField = z.string().trim().toLowerCase().email("Enter a valid email address.").max(255);
export const sellerFields = z.object({
  email: emailField.refine(
    (v) => v !== CONTACT.email.toLowerCase(),
    "Please use a different email for your account.",
  ),
  full_name: z.string().trim().min(2, "Enter your full name.").max(100),
  phone: phoneField,
  password: z
    .string()
    .min(8, "Use at least 8 characters for your password.")
    .refine((v) => !!v.trim(), "Your password cannot be all spaces."),
});

class FormError extends Error {}
export function authMessage(
  error: unknown,
  fallback = "We couldn't sign you in. Check your details and try again.",
) {
  if (error instanceof FormError) return error.message;
  const { code, status, name } = (error ?? {}) as { code?: string; status?: number; name?: string };
  if (status === 429) return "Too many attempts. Please wait a few minutes before trying again.";
  if (error instanceof TypeError || name === "AuthRetryableFetchError" || status === 0)
    return "We couldn’t reach the account service. Please try again.";
  switch (code) {
    case "invalid_credentials":
      return "Email or password is incorrect. Please try again.";
    case "user_already_exists":
    case "email_exists":
      return "An account already uses this email. Sign in instead.";
    case "email_address_invalid":
    case "validation_failed":
      return "Please check your email address and try again.";
    case "weak_password":
      return "Choose a stronger password with at least 8 characters.";
    case "same_password":
      return "Choose a password different from your current one.";
    case "email_not_confirmed":
      return "This account needs help signing in. Please contact Nimra Properties.";
    case "session_not_found":
    case "session_expired":
    case "refresh_token_not_found":
    case "bad_jwt":
    case "PGRST301":
      return "Your session expired. Please sign in again.";
    default:
      return fallback;
  }
}

export async function sellerAccess(
  mode: "signup" | "signin",
  email: string,
  password: string,
  full_name: string,
  phone: string,
  kind: "seller" | "buyer" = "seller",
) {
  if (visualPreview) throw new FormError(visualPreviewNotice);
  const finishAuthentication = beginCustomerAuthentication();
  try {
    if (mode === "signin") {
      const parsed = emailField.safeParse(email);
      if (!parsed.success) throw new FormError("Enter a valid email address.");
      const { data, error } = await supabase.auth.signInWithPassword({
        email: parsed.data,
        password,
      });
      if (error) throw error;
      const access = await getCustomerAccess();
      if (access.error || !access.data) {
        await supabase.auth.signOut({ scope: "local" });
        throw new FormError("The account service couldn’t verify your access. Please try again.");
      }
      const actualRole = portalKind(access.data,kind);
      if (actualRole !== kind && actualRole !== "locked" && !canActivatePortal(access.data,kind)) {
        await supabase.auth.signOut({ scope: "local" });
        throw new FormError("Use the sign-in page for your account type.");
      }
      const sessionRole = actualRole === "seller" || actualRole === "buyer" ? actualRole : kind;
      rememberCustomerActivity(data.user.id, sessionRole);
      rememberCustomerPortal(data.user.id,sessionRole);
      return data.user.id;
    }
    if (isolatedReview)
      throw new FormError(
        "Registration is unavailable in the synthetic review. Use a review account.",
      );
    const parsed = sellerFields.safeParse({ email, password, full_name, phone });
    if (!parsed.success)
      throw new FormError(parsed.error.issues[0]?.message ?? "Check your registration details.");
    // Avoid sending confirmation emails if project settings change.
    const settings = await fetch(import.meta.env["VITE_SUPABASE_URL"] + "/auth/v1/settings", {
      headers: { apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] },
      cache: "no-store",
    });
    if (!settings.ok || (await settings.json()).mailer_autoconfirm !== true)
      throw new FormError(
        "Registration is temporarily unavailable. Please try again later or contact Nimra Properties.",
      );
    const account = parsed.data;
    const { data, error } = await supabase.auth.signUp({
      email: account.email,
      password: account.password,
      options: {
        data: {
          full_name: account.full_name,
          phone: account.phone,
          ...(kind === "buyer" ? { account_kind: "buyer" } : {}),
        },
      },
    });
    if (error) throw error;
    if (!data.session || !data.user)
      throw new FormError(
        "We couldn't start your session. Try signing in or contact Nimra Properties.",
      );
    rememberCustomerActivity(data.user.id, kind);
    rememberCustomerPortal(data.user.id,kind);
    return data.user.id;
  } finally {
    finishAuthentication();
  }
}
