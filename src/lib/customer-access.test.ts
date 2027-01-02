import { describe,expect,it,vi } from "vitest";
import { legacyCustomerAccess,hasPortal,canActivatePortal,portalKind,lastCustomerPortal,rememberCustomerPortal,getCustomerAccess,calendarItemsForPortal,calendarActionForPortal,managedVisitItineraryForPortal,activateCustomerPortal } from "./customer-access";
const mock=vi.hoisted(()=>({rpc:vi.fn(),getSession:vi.fn(async()=>({data:{session:{user:{id:"same-account"}}}}))}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:mock.rpc,auth:{getSession:mock.getSession}}}));
vi.mock("@/lib/visual-preview",()=>({visualPreview:false,isolatedReview:false}));
describe("customer portal membership and selection",()=>{
  it("does not treat an Owner as a Seeker without explicit backend enablement",()=>{
    const owner=legacyCustomerAccess("seller");
    expect(hasPortal(owner,"buyer")).toBe(false);
    expect(canActivatePortal(owner,"buyer")).toBe(false);
    expect(portalKind(owner,"buyer")).toBe("seller");
    expect(canActivatePortal({...owner,dual_enabled:true},"buyer")).toBe(true);
  });
  it("chooses either authorized portal after membership activation",()=>{
    const both={owner:true,seeker:true,admin:false,locked:false,dual_enabled:true};
    expect(portalKind(both,"seller")).toBe("seller");
    expect(portalKind(both,"buyer")).toBe("buyer");
    expect(canActivatePortal(both,"buyer")).toBe(false);
  });
  it("keeps admins and locked accounts outside activation",()=>{
    const admin={...legacyCustomerAccess("admin"),dual_enabled:true};
    const locked={...legacyCustomerAccess("locked"),dual_enabled:true};
    expect(portalKind(admin,"buyer")).toBe("admin");
    expect(canActivatePortal(admin,"buyer")).toBe(false);
    expect(portalKind(locked,"seller")).toBe("locked");
    expect(canActivatePortal(locked,"seller")).toBe(false);
  });
  it("uses server-proven membership and role-specific calendar when enabled",async()=>{
    const both={owner:true,seeker:true,admin:false,locked:false,dual_enabled:true};
    mock.rpc.mockImplementation((name)=>Promise.resolve({data:name==="customer_access"?both:[],error:null}));
    expect((await getCustomerAccess()).data).toEqual(both);
    await calendarItemsForPortal("seller");
    expect(mock.rpc).toHaveBeenCalledWith("calendar_items_for_role",{p_role:"owner"});
    await calendarItemsForPortal("buyer");
    expect(mock.rpc).toHaveBeenCalledWith("calendar_items_for_role",{p_role:"seeker"});
    await calendarActionForPortal("seller",{action:"confirm",id:"visit"});
    expect(mock.rpc).toHaveBeenCalledWith("calendar_action_for_role",{p_role:"owner",payload:{action:"confirm",id:"visit"}});
    await managedVisitItineraryForPortal("buyer","visit");
    expect(mock.rpc).toHaveBeenCalledWith("managed_visit_itinerary_for_role",{p_role:"seeker",appointment:"visit"});
  });
  it("keeps legacy actions while server gate is off, and denies wrong-role intent",async()=>{
    const owner={owner:true,seeker:false,admin:false,locked:false,dual_enabled:false};
    mock.rpc.mockImplementation((name)=>Promise.resolve({data:name==="customer_access"?owner:[],error:null}));
    await calendarItemsForPortal("seller");
    expect(mock.rpc).toHaveBeenCalledWith("calendar_items");
    expect((await calendarItemsForPortal("buyer")).error).not.toBeNull();
  });
  it("activates the new profile using the existing authenticated identity",async()=>{
    const both={owner:true,seeker:true,admin:false,locked:false,dual_enabled:true};
    mock.rpc.mockResolvedValue({data:both,error:null});
    expect(await activateCustomerPortal("buyer","Same Person","9876543210")).toEqual(both);
    expect(mock.rpc).toHaveBeenCalledWith("activate_customer_profile",{p_role:"seeker",p_name:"Same Person",p_phone:"9876543210"});
    expect(lastCustomerPortal("same-account")).toBe("buyer");
  });
  it("stores only a per-user device portal preference",()=>{
    rememberCustomerPortal("owner-id","seller");
    rememberCustomerPortal("seeker-id","buyer");
    expect(lastCustomerPortal("owner-id")).toBe("seller");
    expect(lastCustomerPortal("seeker-id")).toBe("buyer");
    expect(lastCustomerPortal("unknown-id")).toBeUndefined();
  });
});
