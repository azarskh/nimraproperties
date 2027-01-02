import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
const { rpc, propertyQuery } = vi.hoisted(() => ({ rpc: vi.fn(), propertyQuery: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc, from: () => ({ select: () => ({ in: propertyQuery }) }) },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: React.ComponentType }) => ({
    options,
    useParams: () => ({ requestId: "request-fixture" }),
  }),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/components/admin/AdminShell", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/admin/AdminContactActions", () => ({
  AdminContactActions: () => <span>Contact actions</span>,
}));
vi.mock("@/components/Appointments", () => ({
  Appointments: () => <p>Appointment actions loaded</p>,
}));
vi.mock("@/components/admin/AdminTermsAudit", () => ({
  AdminTermsAudit: () => <h3>Terms & Conditions acceptance</h3>,
}));
vi.mock("@/components/concierge/ConciergeServicePayment", () => ({
  ConciergeServicePayment: () => <p>Payment form loaded</p>,
}));
vi.mock("@/components/concierge/ServiceCancellationReview", () => ({
  ServiceCancellationReview: () => <p>Refund review loaded</p>,
}));
import { Route } from "@/routes/admin.service-requests.$requestId";
import {
  nextServiceAction,
  serviceGroup,
  displayServiceStatus,
} from "@/lib/service-detail-workflow";
import type { ServiceQuoteLine, ServiceQuoteRecord } from "@/lib/service-quotes";
const customer = {
  id: "request-fixture",
  reference: "CS-TEST-001",
  location: "Dhanori",
  source: "website",
  full_name: "Fixture Customer",
  phone: "+919999990001",
  verified_at: "2027-01-01T00:00:00Z",
  contact_id: "contact",
  contact_via: "whatsapp",
  email: "fixture@example.invalid",
};
const offered = {
  id: "quote-offer",
  version: 1,
  status: "offered",
  scope: "Paint the main living room",
  amount: 12500,
  response: null,
  created_at: "2027-01-01T00:00:00Z",
};
const accepted = {
  ...offered,
  id: "quote-accepted",
  status: "accepted",
  payment_state: "verified",
  receipt: {
    id: "receipt-1",
    amount: 12500,
    reference: "QA-RECEIPT",
    verified_at: "2027-01-02T00:00:00Z",
  },
};
const line = (
  id: string,
  title: string,
  extra: Partial<ServiceQuoteLine> = {},
): ServiceQuoteLine => ({
  id,
  title,
  request_notes: "Service notes",
  appointment_status: "requested",
  inspection_state: "not_required",
  quote: null,
  ...extra,
});
const record: ServiceQuoteRecord = {
  reference: "CS-TEST-001",
  location: "Dhanori",
  preferred_date: null,
  admin_contact: customer,
  requester: { name: customer.full_name, phone: customer.phone },
  lines: [
    line("inspect", "Inspection service", { inspection_state: "required" }),
    line("offer", "Painting", { quote: offered }),
    line("pay", "Cleaning", {
      quote: { ...accepted, id: "quote-pay", payment_state: "pending", receipt: null },
    }),
    line("scheduled", "Plumbing", {
      appointment_status: "scheduled",
      scheduled_at: "2099-01-04T10:00:00Z",
      quote: { ...accepted, id: "quote-scheduled" },
    }),
    line("complete", "Photography", {
      appointment_status: "completed",
      quote: { ...accepted, id: "quote-completed" },
    }),
    line("cancelled", "Maintenance", {
      appointment_status: "cancelled",
      quote: { ...accepted, id: "quote-cancelled" },
    }),
  ],
};
beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation((name: string, args?: Record<string, unknown>) =>
    Promise.resolve({
      error: null,
      data:
        name === "open_concierge_service"
          ? record
          : name === "admin_concierge_service_queue"
            ? [customer]
            : name === "owner_service_records"
              ? [
                  {
                    id: args?.["appointment"],
                    concierge_request_id: "request-fixture",
                    property_id: "prop-1",
                  },
                ]
              : name === "service_cancellation_status"
                ? {
                    applies: true,
                    review:
                      args?.["line"] === "cancelled"
                        ? { state: "approved", refund_due_paise: 12500, refund: null }
                        : null,
                  }
                : null,
    }),
  );
  propertyQuery.mockResolvedValue({
    data: [{ id: "prop-1", title: "Fixture Property", owner_name: "Fixture Owner" }],
    error: null,
  });
});
describe("service detail progressive disclosure", () => {
  it("groups services and exposes relevant next actions without long forms on initial page", async () => {
    const Page = Route.options.component!;
    render(<Page />);
    expect(await screen.findByRole("heading", { name: "Fixture Property" })).toBeTruthy();
    expect(screen.getByText("Owner: Fixture Owner")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "All 6" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getAllByRole("article")).toHaveLength(6);
    expect(screen.getByRole("tab", { name: "Requested 3" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Scheduled 1" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Completed 1" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Cancelled / closed 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Plan inspection" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share quote" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify advance" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manage appointment" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View receipts & documents" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Record refund" })).toBeTruthy();
    expect(screen.queryByText("What to do next")).toBeNull();
    expect(screen.queryByText("Payment form loaded")).toBeNull();
    expect(screen.queryByText("Appointment actions loaded")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Terms & Conditions acceptance" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Share quote" }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("heading", { name: "Painting" })).toBeTruthy();
    expect(within(drawer).getByRole("button", { name: "Share quote on WhatsApp" })).toBeTruthy();
    expect(within(drawer).getByRole("button", { name: "Download quotation" })).toBeTruthy();
    expect(within(drawer).queryByText("Appointment actions loaded")).toBeNull();
  });
  it("filters cards by lifecycle tab and keeps independent actions reachable", async () => {
    const Page = Route.options.component!;
    render(<Page />);
    await screen.findByRole("heading", { name: "Fixture Property" });
    const select = (name: string) =>
      fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
    select("Scheduled 1");
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Plumbing" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Painting" })).toBeNull();
    select("Completed 1");
    expect(screen.getByRole("button", { name: "View receipts & documents" })).toBeTruthy();
    select("Cancelled / closed 1");
    expect(await screen.findByRole("button", { name: "Record refund" })).toBeTruthy();
    select("Requested 3");
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Verify advance" })).toBeTruthy();
    select("All 6");
    expect(screen.getAllByRole("article")).toHaveLength(6);
  });
  it("opens request-wide consent only through request details and current payment only through its service action", async () => {
    const Page = Route.options.component!;
    render(<Page />);
    await screen.findByRole("heading", { name: "Fixture Property" });
    fireEvent.click(screen.getByRole("button", { name: "Request details" }));
    let drawer = await screen.findByRole("dialog");
    fireEvent.click(within(drawer).getByRole("button", { name: "Consent & history" }));
    expect(
      within(drawer).getByRole("heading", { name: "Terms & Conditions acceptance" }),
    ).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Verify advance" }));
    drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("Payment form loaded")).toBeTruthy();
    expect(within(drawer).queryByText("Appointment actions loaded")).toBeNull();
  });
  it("derives honest next action from payment, inspection, and cancellation state", () => {
    expect(serviceGroup(line("a", "x", { appointment_status: "proposed" }))).toBe("requested");
    expect(
      nextServiceAction(line("a", "x", { quote: { ...accepted, payment_state: "disabled" } }))
        .action,
    ).toBe("payment");
    expect(nextServiceAction(line("a", "x", { quote: accepted })).label).toBe("Schedule service");
    expect(
      nextServiceAction(
        line("a", "x", {
          quote: { ...offered, status: "changes_requested" },
          inspection_state: "required",
        }),
      ).action,
    ).toBe("inspection");
    const pending = {
      applies: true,
      review: { state: "pending" as const, refund_due_paise: null, refund: null },
    };
    expect(
      nextServiceAction(
        line("a", "x", { quote: { ...accepted, payment_state: "pending" } }),
        pending,
      ).label,
    ).toBe("Review payment");
    expect(nextServiceAction(line("a", "x", { quote: accepted }), pending).label).toBe(
      "Review cancellation",
    );
    const approved = {
      applies: true,
      review: { state: "approved" as const, refund_due_paise: 12500, refund: null },
    };
    expect(displayServiceStatus(line("a", "x", { quote: accepted }), approved)).toBe(
      "Cancellation approved",
    );
    expect(nextServiceAction(line("a", "x", { quote: accepted }), approved).label).toBe(
      "Close cancellation",
    );
    expect(
      nextServiceAction(
        line("a", "x", { quote: accepted, appointment_status: "cancelled" }),
        approved,
      ).label,
    ).toBe("Record refund");
  });
});
