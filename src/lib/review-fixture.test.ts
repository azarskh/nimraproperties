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
  it("provides one static synthetic dual account with isolated role records and no writes", async () => {
    const response=await call("/auth/v1/token?grant_type=password",{email:"review.dual@nimra.test",password:"nimra-review-only"});
    expect(response.status).toBe(200);
    const session=await response.json();
    const token=session.access_token;
    const id=session.user.id;
    const access=await(await call("/rest/v1/rpc/customer_access",{},token)).json();
    expect(access).toEqual({owner:true,seeker:true,admin:false,locked:false,dual_enabled:true});
    const ownerProfile=await(await call("/rest/v1/seller_profiles?user_id=eq."+id,undefined,token)).json();
    const seekerProfile=await(await call("/rest/v1/buyer_profiles?user_id=eq."+id,undefined,token)).json();
    expect(ownerProfile).toMatchObject({user_id:id,full_name:"Dual Review Owner",email:"review.dual@nimra.test"});
    expect(seekerProfile).toMatchObject({user_id:id,full_name:"Dual Review Seeker",email:"review.dual@nimra.test"});
    expect(await(await call("/rest/v1/seller_profiles?user_id=eq.00000000-0000-4000-8000-000000000002",undefined,token)).json()).toBeNull();
    const listings=await(await call("/rest/v1/rpc/my_listings",{},token)).json();
    expect(listings).toEqual([expect.objectContaining({ref_code:"PR-DUAL-OWNER-01"})]);
    const ownerVisits=await(await call("/rest/v1/rpc/calendar_items_for_role",{p_role:"owner"},token)).json();
    const seekerVisits=await(await call("/rest/v1/rpc/calendar_items_for_role",{p_role:"seeker"},token)).json();
    expect(ownerVisits).toEqual([expect.objectContaining({reference:"VIS-DUAL-OWNER-01"})]);
    expect(seekerVisits).toEqual([expect.objectContaining({reference:"VIS-DUAL-SEEKER-01"})]);
    expect(ownerVisits[0].id).not.toBe(seekerVisits[0].id);
    expect(await(await call("/rest/v1/rpc/managed_visit_itinerary_for_role",{p_role:"owner",appointment:seekerVisits[0].id},token)).json()).toEqual([]);
    const seekerItinerary=await(await call("/rest/v1/rpc/managed_visit_itinerary_for_role",{p_role:"seeker",appointment:seekerVisits[0].id},token)).json();
    expect(seekerItinerary).toEqual([expect.objectContaining({appointment_id:seekerVisits[0].id})]);
    const ownerNotices=await(await call("/rest/v1/rpc/customer_notifications_for_role",{p_role:"owner"},token)).json();
    const seekerNotices=await(await call("/rest/v1/rpc/customer_notifications_for_role",{p_role:"seeker"},token)).json();
    expect(ownerNotices).toEqual([expect.objectContaining({entity_type:"owner_visit",recipient_id:id})]);
    expect(seekerNotices).toEqual([expect.objectContaining({entity_type:"seeker_visit",recipient_id:id})]);
    expect((await call("/rest/v1/rpc/activate_customer_profile",{p_role:"owner",p_name:"Other",p_phone:"9876543210"},token)).status).toBe(403);
    expect((await call("/rest/v1/rpc/calendar_action_for_role",{p_role:"owner",payload:{id:ownerVisits[0].id,action:"cancel"}},token)).status).toBe(403);
    expect((await call("/rest/v1/rpc/mark_customer_notifications_for_role",{p_role:"owner",p_read:true},token)).status).toBe(403);
    expect((await call("/rest/v1/rpc/submit_concierge_services_with_terms_for_role",{p_role:"owner"},token)).status).toBe(403);
    expect((await call("/rest/v1/rpc/admin_visit_operations",{},token)).status).toBe(403);
    expect((await call("/rest/v1/rpc/calendar_items_for_role",{p_role:"owner"})).status).toBe(403);
    const single=await(await call("/auth/v1/token",{email:"review.owner@nimra.test",password:"nimra-review-only"})).json();
    expect(await(await call("/rest/v1/rpc/customer_access",{},single.access_token)).json()).toEqual({owner:true,seeker:false,admin:false,locked:false,dual_enabled:false});
    expect((await call("/rest/v1/rpc/calendar_items_for_role",{p_role:"seeker"},single.access_token)).status).toBe(403);
  });
  it("returns read-only listing origins and publication workflow to synthetic Admin only", async()=>{
    const admin=await(await call("/auth/v1/token",{email:"review.admin@nimra.test",password:"nimra-review-only"})).json();
    const app="00000000-0000-4000-8000-000000000301";
    const original="00000000-0000-4000-8000-000000000101";
    const dualListing="00000000-0000-4000-8000-000000000104";
    expect(await(await call("/rest/v1/rpc/admin_listing_application_origins",{applications:[app]},admin.access_token)).json()).toEqual({[app]:"owner_submitted"});
    expect(await(await call("/rest/v1/rpc/admin_listing_publication_workflow",{property:original},admin.access_token)).json()).toMatchObject({terms_ready:true,origin:"owner_submitted",review_unresolved:false});
    expect(await(await call("/rest/v1/rpc/admin_listing_publication_workflow",{property:dualListing},admin.access_token)).json()).toMatchObject({terms_ready:true,origin:"admin_assisted"});
    const draft="00000000-0000-4000-8000-000000000105";
    expect(await(await call("/rest/v1/rpc/admin_listing_publication_workflow",{property:draft},admin.access_token)).json()).toMatchObject({terms_ready:false,review_unresolved:true,review_has_changes:true,origin:"admin_assisted"});
    expect(await(await call("/rest/v1/rpc/admin_concierge_listing_status",{property:draft},admin.access_token)).json()).toMatchObject({status:"changes_requested",owner_changes:{carpet_area:{before:700,after:750}}});
    expect(await(await call("/rest/v1/properties?id=eq."+draft)).json()).toEqual([]);
    expect((await call("/rest/v1/rpc/admin_listing_publication_workflow",{property:original})).status).toBe(403);
  });
});
