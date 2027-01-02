import { isolatedReview } from "@/lib/visual-preview";
import { productionOrigin } from "./production-url";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export const callback = productionOrigin + "/admin/reset-password";

// Only the PKCE verifier needs to survive opening an email in another tab.
// Never persist a recovery session or replace the site's normal login.
export function recoveryStorage() {
  const memory = new Map<string, string>();
  return {
    getItem(key: string) {
      return key.includes("code-verifier") ? localStorage.getItem(key) : (memory.get(key) ?? null);
    },
    setItem(key: string, value: string) {
      if (key.includes("code-verifier")) localStorage.setItem(key, value);
      else memory.set(key, value);
    },
    removeItem(key: string) {
      if (key.includes("code-verifier")) localStorage.removeItem(key);
      else memory.delete(key);
    },
  };
}

function createRecovery() {
  return createClient<Database>(
    import.meta.env["VITE_SUPABASE_URL"],
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
    {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: false,
        storageKey: "nimra-admin-recovery",
        storage: recoveryStorage(),
        autoRefreshToken: false,
      },
    },
  );
}
let client: ReturnType<typeof createRecovery> | undefined;
export function recovery() {
  if (isolatedReview) throw new Error("Recovery is unavailable in synthetic review.");
  return (client ??= createRecovery());
}

export async function verifyRecovery(code: string) {
  if (!code) return false;
  const api = recovery();
  const { data, error } = await api.auth.exchangeCodeForSession(code);
  if (error || !data.session) return false;
  if ("redirectType" in data && data.redirectType === "recovery") {
    const role = await api.rpc("is_admin");
    if (!role.error && role.data === true) return true;
  }
  await api.auth.signOut({ scope: "local" });
  return false;
}
