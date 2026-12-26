import { expect, it, vi, afterEach } from "vitest";
import { callback, recovery, verifyRecovery, recoveryStorage } from "./admin-recovery";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
});

it("keeps recovery sessions out of persistent storage", () => {
  const store = recoveryStorage();
  store.setItem("session", "sample");
  expect(recoveryStorage().getItem("session")).toBeNull();
  store.setItem("test-code-verifier", "proof");
  expect(recoveryStorage().getItem("test-code-verifier")).toBe("proof");
});
it("rejects a missing callback code", async () => {
  expect(await verifyRecovery("")).toBe(false);
});
it.each([false, true])(
  "checks admin membership after a browser-bound reset, admin=%s",
  async (admin) => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test");
    const requests: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = new URL(input);
        requests.push(url.pathname);
        if (url.pathname.endsWith("/recover")) {
          expect(url.searchParams.get("redirect_to")).toBe(callback);
          return Response.json({});
        }
        if (url.pathname.endsWith("/token"))
          return Response.json({
            access_token: "test",
            refresh_token: "test",
            expires_in: 3600,
            user: { id: "example" },
          });
        if (url.pathname.endsWith("/is_admin")) return Response.json(admin);
        if (url.pathname.endsWith("/logout")) return Response.json({});
        throw new Error("Unexpected request");
      }),
    );
    const api = recovery();
    expect(
      (await api.auth.resetPasswordForEmail("admin@example.invalid", { redirectTo: callback }))
        .error,
    ).toBeNull();
    expect(await verifyRecovery("sample")).toBe(admin);
    expect(requests).toContain("/rest/v1/rpc/is_admin");
    expect(!!(await api.auth.getSession()).data.session).toBe(admin);
  },
);
