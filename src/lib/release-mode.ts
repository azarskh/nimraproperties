export const liveSupabaseOrigin = "https://lrljotblgtcwdsscvbya.supabase.co";
export type ReleaseMode = "visual" | "local-fixture" | "isolated-review" | "production";
type Environment = Record<string, string | undefined>;

function isGitProduction(env: Environment) {
  return (
    env["VERCEL"] === "1" &&
    env["VERCEL_ENV"] === "production" &&
    env["VERCEL_GIT_COMMIT_REF"] === "main" &&
    env["NIMRA_PRODUCTION_RELEASE"] === "1"
  );
}

function validProjectJwt(key: string, role: "anon" | "service_role") {
  try {
    const [header, payload, signature, extra] = key.split(".");
    if (!header || !payload || !signature || extra !== undefined) return false;
    const claims: unknown = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
    return (
      typeof claims === "object" &&
      claims !== null &&
      "role" in claims &&
      claims.role === role &&
      "ref" in claims &&
      claims.ref === "lrljotblgtcwdsscvbya"
    );
  } catch {
    return false;
  }
}

export function validPublicKey(key: string | undefined) {
  return !!key && (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) || validProjectJwt(key, "anon"));
}

function validServerKey(key: string | undefined) {
  return !!key && (/^sb_secret_[A-Za-z0-9_-]+$/.test(key) || validProjectJwt(key, "service_role"));
}

export function isolatedReviewEnvironment(env: Environment) {
  return (
    env["VERCEL"] === "1" &&
    env["VERCEL_ENV"] === "preview" &&
    env["VERCEL_GIT_COMMIT_REF"] === "review/nimra-legal-roles-20270102"
  );
}
export function releaseMode(env: Environment): ReleaseMode {
  if (isolatedReviewEnvironment(env)) return "isolated-review";
  if (env["VERCEL"] === "1" && env["VERCEL_ENV"] === "production") {
    if (!isGitProduction(env)) {
      throw new Error(
        "An authorized Git main build and explicit production release flag are required.",
      );
    }
    if (
      env["VITE_SUPABASE_URL"] !== liveSupabaseOrigin ||
      !validPublicKey(env["VITE_SUPABASE_PUBLISHABLE_KEY"])
    ) {
      throw new Error("Production needs the existing Nimra project URL and a public Supabase key.");
    }
    return "production";
  }
  if (
    !env["VERCEL"] &&
    env["NIMRA_LOCAL_AUTH_QA"] === "1" &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(env["VITE_SUPABASE_URL"] ?? "")
  ) {
    return "local-fixture";
  }
  return "visual";
}

export function productionRuntimeReady(env: Environment, publicKey: string | undefined) {
  return (
    isGitProduction(env) &&
    env["SUPABASE_URL"] === liveSupabaseOrigin &&
    validPublicKey(publicKey) &&
    env["SUPABASE_PUBLISHABLE_KEY"] === publicKey &&
    validServerKey(env["SUPABASE_SERVICE_ROLE_KEY"])
  );
}
