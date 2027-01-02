import { visualPreview, applicationMode } from "@/lib/visual-preview";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
export type PortalRole = "seller" | "buyer";
const schema = z.object({ owner:z.boolean(), seeker:z.boolean(), admin:z.boolean(), locked:z.boolean(), dual_enabled:z.boolean() });
export type CustomerAccess = z.infer<typeof schema>;
type RpcError = { message:string; code?:string };
type Rpc = (name:string,args?:Record<string,unknown>)=>Promise<{data:unknown;error:RpcError|null}>;
const rpc = (name:string,args?:Record<string,unknown>) => (supabase.rpc as unknown as Rpc)(name,args);
export function legacyCustomerAccess(kind: string): CustomerAccess {
  return {owner:kind==="seller",seeker:kind==="buyer",admin:kind==="admin",locked:kind==="locked",dual_enabled:false};
}
export function hasPortal(access:CustomerAccess,role:PortalRole) {
  return !access.admin && !access.locked && (role==="seller" ? access.owner : access.seeker);
}
export function canActivatePortal(access:CustomerAccess,role:PortalRole) {
  return access.dual_enabled && !access.admin && !access.locked && !hasPortal(access,role) &&
    hasPortal(access,role==="seller"?"buyer":"seller");
}
export function portalKind(access:CustomerAccess,preferred?:PortalRole) {
  if(access.admin) return "admin";
  if(access.locked) return "locked";
  if(preferred && hasPortal(access,preferred)) return preferred;
  if(access.seeker) return "buyer";
  if(access.owner) return "seller";
  return "guest";
}
export async function getCustomerAccess():Promise<{data:CustomerAccess|null;error:RpcError|null}> {
  const result = await rpc("customer_access");
  const parsed=schema.safeParse(result.data);
  if(!result.error && parsed.success && (parsed.data.dual_enabled || !(parsed.data.owner && parsed.data.seeker))) return {data:parsed.data,error:null};
  // Legacy release / disconnected fixtures do not have this function. Never
  // infer additional membership from client state, even for a fallback.
  if(result.error?.code==="PGRST202" || result.error?.code==="42883" || !result.error || (visualPreview && result.error?.code==="visual_preview") || (String(applicationMode)==="isolated-review" && result.error?.code==="synthetic_review_read_only")) {
    const old=await supabase.rpc("customer_kind");
    return old.error ? {data:null,error:old.error} : {data:legacyCustomerAccess(old.data ?? "guest"),error:null};
  }
  return {data:null,error:result.error};
}
export async function customerRoleFor(preferred?:PortalRole) {
  const result=await getCustomerAccess();
  return {data:result.data ? portalKind(result.data,preferred) : null,error:result.error};
}
const key=(id:string)=>"nimra-customer-portal:"+id;
export function lastCustomerPortal(id:string):PortalRole|undefined {
  try { const value=localStorage.getItem(key(id));return value==="buyer"||value==="seller"?value:undefined; } catch { return undefined; }
}
export function rememberCustomerPortal(id:string,role:PortalRole) {
  try { localStorage.setItem(key(id),role); } catch { /* Optional device preference only. */ }
  if(typeof window!=="undefined") window.dispatchEvent(new Event("nimra-customer-portal-changed"));
}
export async function activateCustomerPortal(role:PortalRole,name:string,phone:string) {
  const result=await rpc("activate_customer_profile",{p_role:role==="seller"?"owner":"seeker",p_name:name,p_phone:phone});
  const parsed=schema.safeParse(result.data);
  if(result.error || !parsed.success || !hasPortal(parsed.data,role))
    throw new Error(result.error?.message || "Could not activate your account section.");
  const session=await supabase.auth.getSession();
  if(session.data.session) rememberCustomerPortal(session.data.session.user.id,role);
  return parsed.data;
}

// Route intent is passed explicitly. The server verifies actual membership and
// filters each query or action; the remembered portal is only launch preference.
export async function calendarItemsForPortal(role:PortalRole|"admin") {
  if(role==="admin") return supabase.rpc("calendar_items");
  const access=await getCustomerAccess();
  if(access.error || !access.data) return {data:null,error:access.error??{message:"Access unavailable",code:undefined}};
  if(!hasPortal(access.data,role))return {data:null,error:{message:"Portal membership required",code:undefined}};
  if(!access.data.dual_enabled)return supabase.rpc("calendar_items");
  return rpc("calendar_items_for_role",{p_role:role==="seller"?"owner":"seeker"});
}
export async function calendarActionForPortal(role:PortalRole|"admin",payload:Record<string,string|null>) {
  if(role==="admin") return supabase.rpc("calendar_action",{payload});
  const access=await getCustomerAccess();
  if(access.error || !access.data) return {data:null,error:access.error??{message:"Access unavailable",code:undefined}};
  if(!hasPortal(access.data,role))return {data:null,error:{message:"Portal membership required",code:undefined}};
  if(!access.data.dual_enabled)return supabase.rpc("calendar_action",{payload});
  return rpc("calendar_action_for_role",{p_role:role==="seller"?"owner":"seeker",payload});
}
export async function managedVisitItineraryForPortal(role:PortalRole|"admin",appointment?:string) {
  if(role==="admin") return supabase.rpc("managed_visit_itinerary",appointment?{appointment}:{});
  const access=await getCustomerAccess();
  if(access.error || !access.data || !hasPortal(access.data,role))return {data:null,error:access.error??{message:"Portal membership required",code:undefined}};
  if(!access.data.dual_enabled)return supabase.rpc("managed_visit_itinerary",appointment?{appointment}:{});
  return rpc("managed_visit_itinerary_for_role",{p_role:role==="seller"?"owner":"seeker",...(appointment?{appointment}:{})});
}
