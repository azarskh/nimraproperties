import { describe, expect, it } from "vitest";
import {
  liveSupabaseOrigin,
  productionRuntimeReady,
  releaseMode,
  validPublicKey,
} from "./release-mode";

const production = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  VERCEL_GIT_COMMIT_REF: "main",
  NIMRA_PRODUCTION_RELEASE: "1",
  VITE_SUPABASE_URL: liveSupabaseOrigin,
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
};

describe("Nimra release boundaries", () => {
  it("keeps previews and non-main deployments disconnected even with inherited configuration", () => {
    expect(releaseMode({ ...production, VERCEL_ENV: "preview" })).toBe("visual");
    expect(() =>
      releaseMode({ ...production, VERCEL_GIT_COMMIT_REF: "feature/free-visits-concierge" }),
    ).toThrow();
    expect(() => releaseMode({ ...production, NIMRA_PRODUCTION_RELEASE: "0" })).toThrow();
  });

  it("permits isolated review only in its exact Vercel preview branch", () => {
    const env = {
      ...production,
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "review/nimra-legal-roles-20270102",
    };
    expect(releaseMode(env)).toBe("isolated-review");
    expect(releaseMode({ ...env, VERCEL_GIT_COMMIT_REF: "other" })).toBe("visual");
    expect(() => releaseMode({ ...env, VERCEL_ENV: "production" })).toThrow();
  });
  it("permits only loopback fixtures in local QA mode", () => {
    expect(
      releaseMode({ NIMRA_LOCAL_AUTH_QA: "1", VITE_SUPABASE_URL: "http://127.0.0.1:55499" }),
    ).toBe("local-fixture");
    expect(releaseMode({ NIMRA_LOCAL_AUTH_QA: "1", VITE_SUPABASE_URL: liveSupabaseOrigin })).toBe(
      "visual",
    );
  });

  it("allows only the configured primary backend and public key in a production build", () => {
    expect(releaseMode(production)).toBe("production");
    expect(() =>
      releaseMode({ ...production, VITE_SUPABASE_URL: "https://another-project.supabase.co" }),
    ).toThrow();
    expect(() =>
      releaseMode({ ...production, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_synthetic" }),
    ).toThrow();
    const fakeJwt = (role: string, ref: string) =>
      "header." + btoa(JSON.stringify({ role, ref })).replaceAll("=", "") + ".signature";
    expect(validPublicKey(fakeJwt("anon", "lrljotblgtcwdsscvbya"))).toBe(true);
    expect(validPublicKey(fakeJwt("service_role", "lrljotblgtcwdsscvbya"))).toBe(false);
  });

  it("fails closed if runtime configuration differs from the production build", () => {
    const env = {
      ...production,
      SUPABASE_URL: liveSupabaseOrigin,
      SUPABASE_PUBLISHABLE_KEY: production.VITE_SUPABASE_PUBLISHABLE_KEY,
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_synthetic",
    };
    expect(productionRuntimeReady(env, production.VITE_SUPABASE_PUBLISHABLE_KEY)).toBe(true);
    expect(
      productionRuntimeReady(
        { ...env, SUPABASE_URL: "http://127.0.0.1:55499" },
        env.SUPABASE_PUBLISHABLE_KEY,
      ),
    ).toBe(false);
    expect(productionRuntimeReady(env, "sb_publishable_different")).toBe(false);
  });
});
