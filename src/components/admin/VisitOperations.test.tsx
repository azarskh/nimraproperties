import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  VisitOperationsCard,
  VisitOperationsWorkspace,
  type VisitOperation,
} from "./VisitOperations";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    "aria-label": label,
    target,
  }: {
    children: React.ReactNode;
    to: string;
    params?: Record<string, string>;
    "aria-label"?: string;
    target?: string;
  }) => (
    <a
      href={Object.entries(params ?? {}).reduce(
        (url, [key, value]) => url.replace("$" + key, value),
        to,
      )}
      aria-label={label}
      target={target}
    >
      {children}
    </a>
  ),
}));
vi.mock("./AppointmentCalendar", () => ({ AppointmentCalendar: () => <div>Calendar</div> }));
const row: VisitOperation = {
  id: "visit-1",
  reference: "SV-QA-1",
  property_id: "property-1",
  property_title: "Synthetic test home",
  property_reference: "PR-1",
  property_slug: "test-home",
  property_image: null,
  locality: "Dhanori",
  seeker_name: "Synthetic seeker",
  seeker_phone: "+919999999999",
  seeker_email: null,
  owner_name: "Synthetic owner",
  owner_phone: "+918888888888",
  starts_at: "2035-01-02T05:30:00Z",
  ends_at: "2035-01-02T06:00:00Z",
  status: "scheduled",
  requirement_id: "req-1",
  group_id: "group-1",
  group_capacity: 4,
  participant_count: 2,
  assessment: null,
  follow_up_date: null,
  notes: null,
  actual_response: null,
  response_comment: null,
  owner_access_confirmed: true,
  history: [],
};
beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: [], error: null });
});
it("renders each property visit with concealed contact numbers and direct phone actions", () => {
  render(<VisitOperationsCard row={row} refresh={vi.fn()} />);
  expect(screen.getByText("Synthetic test home")).toBeInTheDocument();
  expect(screen.getByText(/2 seekers at this slot/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Call seeker" })).toHaveAttribute(
    "href",
    "tel:+919999999999",
  );
  expect(screen.getByRole("link", { name: "Call owner" })).toHaveAttribute(
    "href",
    "tel:+918888888888",
  );
  expect(screen.queryByText("+919999999999")).not.toBeInTheDocument();
  expect(screen.queryByText("+918888888888")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reschedule" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark completed" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Skip visit" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "No-show" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "View property" })).not.toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Open public property listing: Synthetic test home" }),
  ).toHaveAttribute("href", "/properties/test-home");
  expect(screen.getByRole("link", { name: "Visit details: SV-QA-1" })).toHaveAttribute(
    "href",
    "/admin/visits/visit-1",
  );
  const actions = screen.getByLabelText("Visit actions");
  expect(within(actions).getAllByRole("button")).toHaveLength(3);
});
it("records an individual response without changing the Admin assessment", async () => {
  const refresh = vi.fn();
  render(
    <VisitOperationsCard
      row={{ ...row, status: "completed", assessment: "interested" }}
      refresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Record seeker response" }));
  fireEvent.click(screen.getByRole("button", { name: "Not interested" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("admin_visit_operation_action", {
      appointment: row.id,
      operation: "record_response",
      actual_response: "not_interested",
      response_comment: "",
    }),
  );
  expect(refresh).toHaveBeenCalled();
});
it("organizes follow-ups before outcomes and exposes actual Excel export", async () => {
  rpc.mockImplementation((name: string) =>
    Promise.resolve({
      error: null,
      data:
        name === "admin_visit_operations"
          ? [
              {
                ...row,
                status: "completed",
                assessment: "follow_up_required",
                follow_up_date: "2035-01-07",
                notes: "Ask about documents",
              },
            ]
          : [],
    }),
  );
  render(
    <VisitOperationsWorkspace
      mode="outcomes"
      query=""
      period="upcoming"
      status="all"
      onFilter={vi.fn()}
    />,
  );
  await screen.findByText("Ask about documents");
  expect(
    screen
      .getByRole("heading", { name: "Upcoming follow-ups" })
      .compareDocumentPosition(screen.getByRole("heading", { name: "Visit outcomes" })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Export Excel" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Edit follow-up" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(screen.getByDisplayValue("2035-01-07")).toBeInTheDocument();
});

it("records an eligible no-show through Cancel, preserving its original operation and reason", async () => {
  const refresh = vi.fn();
  render(
    <VisitOperationsCard
      row={{ ...row, starts_at: "2020-01-01T05:30:00Z", ends_at: "2020-01-01T06:00:00Z" }}
      refresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("option", { name: "No-show" })).toBeEnabled();
  fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "No-show" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Record no-show" }));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("admin_visit_operation_action", {
      appointment: row.id,
      operation: "no_show",
      reason: "No-show",
    }),
  );
  expect(refresh).toHaveBeenCalled();
});
it("prevents no-show before a scheduled slot starts, and keeps ordinary cancellation individual", async () => {
  render(<VisitOperationsCard row={row} refresh={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("option", { name: /No-show/ })).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "No-show" } });
  expect(within(dialog).getByRole("button", { name: "Record no-show" })).toBeDisabled();
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText("Reason"), {
    target: { value: "Owner unavailable" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel visit" }));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("admin_visit_operation_action", {
      appointment: row.id,
      operation: "cancel",
      reason: "Owner unavailable",
    }),
  );
});
it("keeps owner confirmation and cross-pitch in visit details rather than the card actions", async () => {
  const refresh = vi.fn();
  const { rerender } = render(
    <VisitOperationsCard
      row={{ ...row, status: "requested", owner_access_confirmed: false }}
      refresh={refresh}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Confirm owner availability" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Cross-pitch similar properties" }),
  ).not.toBeInTheDocument();
  rerender(
    <VisitOperationsCard
      row={{ ...row, status: "requested", owner_access_confirmed: false }}
      refresh={refresh}
      detail
    />,
  );
  expect(screen.getByRole("link", { name: "Cross-pitch similar properties" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Confirm owner availability" }));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("admin_visit_operation_action", {
      appointment: row.id,
      operation: "confirm",
    }),
  );
});
