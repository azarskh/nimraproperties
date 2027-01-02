import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,describe,expect,it,vi } from "vitest";
import { CustomerPortalActivation } from "./CustomerPortalSwitch";
const mock=vi.hoisted(()=>({
  rpc:vi.fn(),getSession:vi.fn(async()=>({data:{session:{user:{id:"single-id"}}}})),
  onAuthStateChange:vi.fn(()=>({data:{subscription:{unsubscribe:vi.fn()}}})),
  from:vi.fn(()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{full_name:"Same Person",phone:"9876543210"}})})})})),
}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{rpc:mock.rpc,from:mock.from,auth:{getSession:mock.getSession,onAuthStateChange:mock.onAuthStateChange}}}));
vi.mock("@/lib/visual-preview",()=>({visualPreview:false,isolatedReview:false}));
vi.mock("@/lib/seller-auth",async()=>{const {z}=await import("zod");return {phoneField:z.string().min(10)};});
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe("existing identity activation",()=>{
  it("activates Seeker using existing Owner details, no second signup",async()=>{
    const owner={owner:true,seeker:false,admin:false,locked:false,dual_enabled:true};
    mock.rpc.mockImplementation((name)=>Promise.resolve({data:name==="customer_access"?owner:{...owner,seeker:true},error:null}));
    const done=vi.fn();
    render(<CustomerPortalActivation role="buyer" onActivated={done} />);
    await screen.findByText("Activate your Seeker profile");
    await waitFor(()=>expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe("Same Person"));
    fireEvent.click(screen.getByRole("button",{name:"Activate Seeker profile"}));
    await waitFor(()=>expect(done).toHaveBeenCalledOnce());
    expect(mock.rpc).toHaveBeenCalledWith("activate_customer_profile",{p_role:"seeker",p_name:"Same Person",p_phone:"9876543210"});
    expect(mock.from).toHaveBeenCalledWith("seller_profiles");
  });
  it("keeps activation unavailable when server gate is off",async()=>{
    mock.rpc.mockResolvedValue({data:{owner:true,seeker:false,admin:false,locked:false,dual_enabled:false},error:null});
    render(<CustomerPortalActivation role="buyer" onActivated={vi.fn()}/>);
    await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith("customer_access",undefined));
    expect(screen.queryByText("Activate your Seeker profile")).toBeNull();
  });
});
