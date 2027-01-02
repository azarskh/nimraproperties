import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerSessionProvider } from "./CustomerSessionProvider";
import { CUSTOMER_IDLE_MS, customerActivity, rememberCustomerActivity } from "@/lib/customer-inactivity";

const mock = vi.hoisted(() => ({
  location: { pathname: "/seller/dashboard", searchStr: "" },
  navigate: vi.fn(async () => {}),
  session: vi.fn(),
  kind: vi.fn(),
  signOut: vi.fn(async (_options: unknown) => ({ error: null })),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  toast: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useLocation: () => mock.location,
  useNavigate: () => mock.navigate,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: mock.session, signOut: mock.signOut, onAuthStateChange: mock.onAuthStateChange },
    rpc: mock.kind,
  },
}));
vi.mock("sonner", () => ({ toast: { info: mock.toast } }));

function session(id: string) {
  mock.session.mockResolvedValue({ data: { session: { user: { id } } }, error: null });
}
function mount() {
  return render(<CustomerSessionProvider><div>Private account</div></CustomerSessionProvider>);
}
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mock.location = { pathname: "/seller/dashboard", searchStr: "" };
  mock.kind.mockResolvedValue({ data: "seller", error: null });
});
afterEach(cleanup);

describe("customer session gate", () => {
  it("blocks expired private content before local logout", async () => {
    const id = "expired-provider-owner";
    session(id);
    rememberCustomerActivity(id, "seller", Date.now() - CUSTOMER_IDLE_MS - 1000);
    mount();
    expect(screen.queryByText("Private account")).toBeNull();
    await waitFor(() => expect(mock.signOut).toHaveBeenCalledWith({ scope: "local" }));
    await waitFor(() => expect(mock.navigate).toHaveBeenCalledWith({ to: "/seller/login", replace: true }));
  });
  it("keeps a recently active Seeker signed in", async () => {
    const id = "active-provider-seeker";
    session(id);
    mock.location.pathname = "/buyer/dashboard";
    mock.kind.mockResolvedValue({ data: "buyer", error: null });
    rememberCustomerActivity(id, "buyer", Date.now() - CUSTOMER_IDLE_MS + 60000);
    mount();
    expect(await screen.findByText("Private account")).toBeTruthy();
    expect(mock.signOut).not.toHaveBeenCalled();
    expect(customerActivity(id)!.last).toBeGreaterThan(Date.now() - 60000);
  });
  it("does not run customer expiry for a verified administrator", async () => {
    const id = "admin-provider";
    session(id);
    mock.location.pathname = "/admin/dashboard";
    mock.kind.mockResolvedValue({ data: "admin", error: null });
    rememberCustomerActivity(id, "seller", Date.now() - CUSTOMER_IDLE_MS - 1000);
    mount();
    await waitFor(() => expect(mock.kind).toHaveBeenCalledWith("customer_kind"));
    expect(screen.getByText("Private account")).toBeTruthy();
    expect(mock.signOut).not.toHaveBeenCalled();
  });
  it("checks an installed-app launch before mounting its redirect", async () => {
    const id = "expired-installed-seeker";
    session(id);
    mock.location = { pathname: "/", searchStr: "?app=1" };
    mock.kind.mockResolvedValue({ data: "buyer", error: null });
    rememberCustomerActivity(id, "buyer", Date.now() - CUSTOMER_IDLE_MS - 1000);
    mount();
    expect(screen.queryByText("Private account")).toBeNull();
    await waitFor(() => expect(mock.signOut).toHaveBeenCalledWith({ scope: "local" }));
  });
});
