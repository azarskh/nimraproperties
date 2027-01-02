import { useEffect,useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { getCustomerAccess,hasPortal,canActivatePortal,lastCustomerPortal,rememberCustomerPortal,activateCustomerPortal,type CustomerAccess,type PortalRole } from "@/lib/customer-access";
import { phoneField } from "@/lib/seller-auth";
import { visualPreview } from "@/lib/visual-preview";
export function useCustomerPortalAccess() {
  const [state,setState]=useState<{id:string;access:CustomerAccess;last?:PortalRole}|null>(null);
  useEffect(()=>{
    let active=true;let revision=0;let timer:ReturnType<typeof setTimeout>;
    async function load(){
      const next=++revision;
      try {
        const session=await supabase.auth.getSession();
        const id=session.data.session?.user.id;
        if(!id){if(active && next===revision)setState(null);return;}
        const result=await getCustomerAccess();
        if(active && next===revision) setState(result.data?{id,access:result.data,...(lastCustomerPortal(id)?{last:lastCustomerPortal(id)!}:{})}:null);
      } catch {if(active && next===revision)setState(null);}
    }
    const refresh=()=>{clearTimeout(timer);timer=setTimeout(()=>void load(),0);};
    const {data}=supabase.auth.onAuthStateChange((event)=>{if(event!=="TOKEN_REFRESHED")refresh();});
    window.addEventListener("nimra-customer-portal-changed",refresh);
    void load();
    return ()=>{active=false;clearTimeout(timer);data.subscription.unsubscribe();window.removeEventListener("nimra-customer-portal-changed",refresh);};
  },[]);
  return state;
}
export function CustomerPortalSwitch({target,menu=false}:{target:PortalRole;menu?:boolean}) {
  const state=useCustomerPortalAccess();
  if(!state?.access.dual_enabled || (!hasPortal(state.access,target)&&!canActivatePortal(state.access,target)))return null;
  const existing=hasPortal(state.access,target);
  const label=(existing?"Switch to ":"Activate ")+(target==="seller"?"Owner":"Seeker");
  const link=<Link to={target==="seller"?(existing?"/seller/dashboard":"/seller/login"):(existing?"/buyer/dashboard":"/buyer/login")} onClick={()=>{if(existing)rememberCustomerPortal(state.id,target);}}>{label}</Link>;
  return menu?<DropdownMenuItem asChild>{link}</DropdownMenuItem>:<Button variant="outline" asChild>{link}</Button>;
}
export function CustomerPortalActivation({role,onActivated,initialName="",initialPhone="",inline=false}:{role:PortalRole;onActivated:()=>void;initialName?:string;initialPhone?:string;inline?:boolean}) {
  const state=useCustomerPortalAccess();
  const [name,setName]=useState(initialName),[phone,setPhone]=useState(initialPhone),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const eligible=!!state&&canActivatePortal(state.access,role)&&!visualPreview;
  useEffect(()=>{
    if(!eligible||!state)return;
    let alive=true;
    const table=role==="seller"?"buyer_profiles":"seller_profiles";
    void supabase.from(table).select("full_name,phone").eq("user_id",state.id).maybeSingle().then(({data})=>{
      if(alive&&data){setName(current=>current||data.full_name||"");setPhone(current=>current||data.phone||"");}
    });
    return()=>{alive=false;};
  },[eligible,role,state?.id]);
  if(!eligible)return null;
  const title=role==="seller"?"Owner":"Seeker";
  async function activate(){
    if(busy||!eligible)return;
    if(name.trim().length<2||name.trim().length>100||!phoneField.safeParse(phone).success){setError("Enter your name and a valid mobile number.");return;}
    setBusy(true);setError("");
    try{ await activateCustomerPortal(role,name,phone);onActivated(); }
    catch(err){setError(err instanceof Error?err.message:"Could not activate this profile. Try again.");}
    finally{setBusy(false);}
  }
  const fields=<>
    <h2 className="font-semibold text-primary">Activate your {title} profile</h2>
    <p className="text-sm text-muted-foreground">Use your existing email and password. Your other profile, listings and visits stay unchanged.</p>
    <label className="block space-y-1 text-sm">Full name<Input required value={name} autoComplete="name" onChange={e=>setName(e.target.value)} /></label>
    <label className="block space-y-1 text-sm">Mobile number<Input required value={phone} autoComplete="tel" inputMode="tel" onChange={e=>setPhone(e.target.value)} /></label>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type={inline?"button":"submit"} className="w-full" disabled={busy} onClick={inline?()=>void activate():undefined}>{busy?"Activating…":"Activate "+title+" profile"}</Button>
  </>;
  return inline?<section className="space-y-3 rounded-lg border p-4 md:col-span-2">{fields}</section>:<form className="space-y-3 rounded-lg border p-4" onSubmit={e=>{e.preventDefault();void activate();}}>{fields}</form>;
}
