import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Route } from "@/routes/service-status.$requestId";
import { serviceDocument } from "@/lib/service-document";
import type { ServiceQuoteRecord } from "@/lib/service-quotes";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (configuration: { component: unknown }) => ({
    ...configuration,
    useParams: () => ({ requestId: "11111111-1111-4111-8111-111111111111" }),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/components/public/PublicLayout", () => ({
  PublicLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/concierge/ConciergeServicePayment", () => ({
  ConciergeServicePayment: () => null,
}));
vi.mock("@/lib/visual-preview", () => ({ visualPreview: false, visualPreviewNotice: "" }));
const quote = {
  id: "quote-1",
  scope: "Clean <script>unsafe</script> rooms",
  amount: 12500,
  version: 1,
  status: "offered",
  response: null,
  created_at: "2027-01-02T10:30:00Z",
};
const base: ServiceQuoteRecord = {
  reference: "CS-2027-0004",
  location: "Dhanori",
  preferred_date: null,
  requester: { name: "QA Requester", phone: "+919000098701" },
  lines: [
    {
      id: "line-1",
      title: "Cleaning",
      request_notes: "Clean rooms",
      appointment_status: "requested",
      quote,
    },
  ],
};
function show(record: ServiceQuoteRecord) {
  rpc.mockReset();
  rpc.mockImplementation((name: string) =>
    Promise.resolve(
      name === "open_concierge_service"
        ? { data: record, error: null }
        : { data: null, error: null },
    ),
  );
  window.history.replaceState(null, "", "#" + "a".repeat(64));
  const Component =
    Route.options?.component ?? (Route as unknown as { component: React.ComponentType }).component;
  return render(<Component />);
}
it("requires terms for accepting the private quotation and shows professional item and total", async () => {
  show(base);
  expect(
    await screen.findByRole("heading", { name: "Proposed service scope and price" }),
  ).toBeTruthy();
  expect(screen.getByText(/Requester: QA Requester/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Your decision"), { target: { value: "accepted" } });
  expect(screen.getByRole("button", { name: "Save decision" })).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /I have read and agree/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save decision" }));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith(
      "respond_concierge_service_terms",
      expect.objectContaining({
        quote: "quote-1",
        response: "accepted",
        accepted_terms: true,
        terms_version: "2027-01-02-v2",
      }),
    ),
  );
});
it("shows inspection status and no premature quotation", async () => {
  show({
    ...base,
    lines: [
      {
        ...base.lines[0]!,
        quote: null,
        inspection_state: "required",
        inspection_instructions: "Please allow a survey of rooms",
      },
    ],
  });
  expect(await screen.findByText(/Physical inspection is required before/)).toBeTruthy();
  expect(screen.getByText("Please allow a survey of rooms")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Download quotation" })).toBeNull();
});
it("provides verified receipt and completion only as distinct appropriate documents", async () => {
  const completed = {
    ...base,
    lines: [
      {
        ...base.lines[0]!,
        appointment_status: "completed",
        quote: {
          ...quote,
          status: "accepted",
          receipt: {
            id: "receipt-id",
            amount: 12500,
            reference: "QA12345678",
            verified_at: "2027-01-02T12:00:00Z",
          },
        },
      },
    ],
  };
  show(completed);
  expect(await screen.findByText(/Your service is complete/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Download payment receipt" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Download completion record" })).toBeTruthy();
  const doc = serviceDocument(completed, completed.lines, "receipt");
  expect(doc?.html).toContain("Verified payment receipt");
  expect(doc?.html).not.toContain("<script>unsafe</script>");
  expect(doc?.html).toContain("&lt;script&gt;");
  expect(serviceDocument(base, base.lines, "receipt")).toBeNull();
  expect(serviceDocument(base, base.lines, "completion")).toBeNull();
});

it("requests cancellation without treating refund as transferred", async () => {
  show({
    ...base,
    lines: [
      {
        ...base.lines[0]!,
        appointment_status: "scheduled",
        scheduled_at: "2027-01-05T10:00:00Z",
        quote: { ...quote, status: "accepted", payment_state: "verified" },
      },
    ],
  });
  rpc.mockImplementation((name: string) =>
    Promise.resolve(
      name === "open_concierge_service"
        ? {
            data: {
              ...base,
              lines: [
                {
                  ...base.lines[0]!,
                  appointment_status: "scheduled",
                  scheduled_at: "2027-01-05T10:00:00Z",
                  quote: { ...quote, status: "accepted", payment_state: "verified" },
                },
              ],
            },
            error: null,
          }
        : name === "service_cancellation_status"
          ? { data: { applies: true, review: null }, error: null }
          : { data: null, error: null },
    ),
  );
  expect(await screen.findByRole("heading", { name: "Cancellation and refund" })).toBeTruthy();
  fireEvent.click(screen.getByText("Request cancellation or review"));
  fireEvent.change(screen.getByLabelText("Reason / circumstances"), {
    target: { value: "Unable to attend at the agreed time" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit for review" }));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("request_service_cancellation", {
      line: "line-1",
      token: "a".repeat(64),
      reason: "Unable to attend at the agreed time",
      nimra_initiated: false,
    }),
  );
});

it("shows an actual verified refund receipt only when refund transfer is recorded", async () => {
  const record = {
    ...base,
    lines: [
      {
        ...base.lines[0]!,
        appointment_status: "cancelled",
        quote: { ...quote, status: "accepted", payment_state: "verified" },
      },
    ],
  };
  show(record);
  rpc.mockImplementation((name: string) =>
    Promise.resolve(
      name === "open_concierge_service"
        ? { data: record, error: null }
        : name === "service_cancellation_status"
          ? {
              data: {
                applies: true,
                review: {
                  state: "approved",
                  eligible_full_refund: true,
                  refund_due_paise: 12500,
                  decision_note: "Approved full refund",
                  reason: "Customer cancelled",
                  initiator: "customer",
                  refund: {
                    id: "refund-id",
                    amount_paise: 12500,
                    reference: "REF123456",
                    refunded_on: "2027-01-02",
                    verified_at: "2027-01-02T14:00:00Z",
                  },
                },
              },
              error: null,
            }
          : { data: null, error: null },
    ),
  );
  expect(await screen.findByRole("heading", { name: "Verified refund receipt" })).toBeTruthy();
  expect(screen.getByText("Reference: REF123456")).toBeTruthy();
  expect(screen.queryByText(/refund due; transfer/)).toBeNull();
});
