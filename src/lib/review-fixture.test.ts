import { describe, expect, it } from "vitest";
import { reviewFixtureFetch } from "./review-fixture.server.mjs";
const call = (path: string, body?: object, token?: string) =>
  reviewFixtureFetch(
    new Request("https://synthetic.test/__nimra_review" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
describe("isolated preview fixture", () => {
  it.each([
    ["admin", "admin"],
    ["owner", "seller"],
    ["seeker", "buyer"],
  ])("accepts only synthetic %s account, returns role and blocks writes", async (account, kind) => {
    const login = await call("/auth/v1/token?grant_type=password", {
      email: "review." + account + "@nimra.test",
      password: "nimra-review-only",
    });
    expect(login.status).toBe(200);
    const data = await login.json();
    const token = data.access_token;
    expect(await (await call("/rest/v1/rpc/customer_kind", {}, token)).json()).toBe(kind);
    expect((await call("/auth/v1/user", undefined, token)).status).toBe(200);
    expect(
      (await call("/auth/v1/token?grant_type=refresh_token", { refresh_token: data.refresh_token }))
        .status,
    ).toBe(200);
    expect((await call("/rest/v1/rpc/admin_visit_operations", {}, token)).status).toBe(
      kind === "admin" ? 200 : 403,
    );
    expect(
      (await call("/rest/v1/rpc/submit_concierge_services_with_terms", {}, token)).status,
    ).toBe(403);
    expect((await call("/rest/v1/rpc/admin_record_service_refund", {}, token)).status).toBe(403);
    const records = await (await call("/rest/v1/rpc/owner_service_records", {}, token)).json();
    expect(records).toHaveLength(kind === "admin" || kind === "seller" ? 8 : 0);
    const register = await call("/rest/v1/rpc/admin_appointment_register", {}, token);
    if (kind === "admin") {
      const appointments = (await register.json()) as { kind: string }[];
      expect(appointments.filter((x) => x.kind === "shoot")).toHaveLength(1);
      expect(appointments.filter((x) => x.kind === "assistance")).toHaveLength(8);
      const profiles = await (
        await call(
          "/rest/v1/seller_profiles?user_id=in.(00000000-0000-4000-8000-000000000002)",
          undefined,
          token,
        )
      ).json();
      expect(profiles).toEqual([
        expect.objectContaining({
          user_id: "00000000-0000-4000-8000-000000000002",
          full_name: "Demo Owner",
        }),
      ]);
    } else {
      expect(register.status).toBe(403);
    }
  });
  it("rejects non-demo credentials and forged access token", async () => {
    expect(
      (await call("/auth/v1/token", { email: "real@example.invalid", password: "wrong" })).status,
    ).toBe(400);
    expect((await call("/auth/v1/user", undefined, "broken.jwt.token")).status).toBe(401);
  });
});
