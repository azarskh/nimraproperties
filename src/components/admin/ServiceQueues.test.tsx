import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { rpc, navigate } = vi.hoisted(() => ({ rpc: vi.fn(), navigate: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: React.ComponentType }) => ({
    options,
    useSearch: () => ({ period: "all" }),
    useNavigate: () => navigate,
  }),
  Outlet: () => null,
  useChildMatches: () => [],
  Link: ({
    children,
    to,
    params,
  }: {
    children: React.ReactNode;
    to: string;
    params?: Record<string, string>;
  }) => (
    <a href={Object.entries(params ?? {}).reduce((p, [k, v]) => p.replace("$" + k, v), to)}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/admin/AppointmentCalendar", () => ({
  AppointmentCalendar: ({ kind }: { kind: string }) => <div>Calendar for {kind}</div>,
}));
vi.mock("@/components/OwnerServices", () => ({ OwnerServices: () => <p>Settings controls</p> }));
vi.mock("@/components/concierge/ServiceRequestForm", () => ({
  ServiceRequestForm: () => <p>New intake fields</p>,
}));
vi.mock("@/components/admin/AdminQuickIntake", () => ({
  ShareForm: () => <p>Tracked recipient form</p>,
}));
vi.mock("@/components/admin/AdminContactActions", () => ({
  AdminContactActions: () => <p>Contact customer</p>,
}));
import { Route as ServiceRoute } from "@/routes/admin.service-requests";
import { Route as PhotoRoute } from "@/routes/admin.photoshoots";
const parent = {
  id: "parent-1",
  reference: "CS-001",
  location: "Dhanori",
  source: "whatsapp",
  full_name: "Sample Client",
  phone: "+919999990001",
  verified_at: null,
  contact_id: "contact",
  contact_via: "whatsapp",
};
const records = [
  {
    id: "line1",
    concierge_request_id: "parent-1",
    service_code: "cleaning",
    status: "new",
    request_notes: "Clean rooms",
  },
  {
    id: "line2",
    concierge_request_id: "parent-1",
    service_code: "painting",
    status: "quoted",
    request_notes: "Paint walls",
  },
];
const appointments = [
  {
    id: "line1",
    kind: "assistance",
    title: "Cleaning",
    status: "requested",
    service_status: "new",
    start: null,
  },
  {
    id: "line2",
    kind: "assistance",
    title: "Painting",
    status: "requested",
    service_status: "quoted",
    start: null,
  },
  {
    id: "older",
    kind: "assistance",
    title: "Earlier assistance",
    status: "completed",
    service_status: "closed",
    start: null,
  },
  {
    id: "shoot1",
    kind: "shoot",
    title: "Sample professional photoshoot",
    reference: "SH-001",
    status: "requested",
    service_status: "new",
    start: null,
    created_at: "2027-01-02T00:00:00Z",
    updated_at: "2027-01-02T00:00:00Z",
    owner: "Sample Owner",
    locality: "Dhanori",
    buyer: null,
    stops: null,
    payment: "unpaid",
  },
];
beforeEach(() => {
  sessionStorage.clear();
  rpc.mockReset();
  rpc.mockImplementation((name: string) =>
    Promise.resolve({
      data:
        name === "admin_concierge_service_queue"
          ? [parent]
          : name === "owner_service_records"
            ? records
            : name === "owner_service_catalogue"
              ? [
                  { code: "cleaning", title: "Cleaning" },
                  { code: "painting", title: "Painting" },
                ]
              : appointments,
      error: null,
    }),
  );
});
afterEach(cleanup);
describe("Admin service and photography list routes", () => {
  it("opens one service list with grouped multi-service request and legacy direct link", async () => {
    const Page = ServiceRoute.options.component!;
    render(<Page />);
    expect(await screen.findByRole("heading", { name: "Dhanori" })).toBeTruthy();
    expect(screen.getByText("Requester:").parentElement?.textContent).toContain("Sample Client");
    expect(screen.getByText("0 of 2 services completed")).toBeTruthy();
    expect(screen.getByText("Cleaning")).toBeTruthy();
    expect(screen.getByText("Painting")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Earlier assistance" })).toBeTruthy();
    expect(
      screen.getAllByRole("link", { name: "View request" }).map((a) => a.getAttribute("href")),
    ).toEqual(
      expect.arrayContaining([
        "/admin/service-requests/parent-1",
        "/admin/service-appointments/older",
      ]),
    );
    expect(screen.queryByText("Sample professional photoshoot")).toBeNull();
    expect(screen.queryByText("No earlier requests.")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Search requests" }), {
      target: { value: "painting" },
    });
    await waitFor(() => expect(screen.queryByText("Earlier assistance")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(await screen.findByText("Settings controls")).toBeTruthy();
  });
  it("shows photoshoots separately with the common toolbar and calendar", async () => {
    const Page = PhotoRoute.options.component!;
    render(<Page />);
    expect(await screen.findByText("Sample professional photoshoot")).toBeTruthy();
    expect(screen.queryByText("Earlier assistance")).toBeNull();
    expect(screen.getByRole("link", { name: "Availability settings" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    expect(await screen.findByText("Calendar for shoot")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Search requests" })).toBeNull();
  });
});
