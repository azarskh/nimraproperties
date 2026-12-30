import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ManagedVisitPayment } from "./ManagedVisitPayment";

const { rpc, upload, getUser, error } = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  getUser: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc, auth: { getUser }, storage: { from: () => ({ upload }) } },
}));
vi.mock("sonner", () => ({ toast: { error, success: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = vi.fn(() => "blob:synthetic-screenshot");
      static override revokeObjectURL = vi.fn();
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

it("keeps the selected screenshot on an upload failure and only submits after a successful retry", async () => {
  rpc.mockResolvedValueOnce({
    data: {
      acceptance_id: "acceptance-fixture",
      amount_paise: 25000,
      deadline: "2027-01-01T10:00:00Z",
      state: "awaiting_payment",
      upi_id: "qa@example",
      payee_name: "QA",
      qr_object: null,
      instructions: null,
      submitted_reference: null,
      booking_reference: null,
    },
  });
  rpc.mockResolvedValue({ data: null });
  getUser.mockResolvedValue({ data: { user: { id: "seeker-fixture" } } });
  upload.mockResolvedValueOnce({ error: { message: "Upload failed" } }).mockResolvedValueOnce({});
  render(<ManagedVisitPayment appointment="fixture" admin={false} accepted refresh={vi.fn()} />);
  const submit = await screen.findByRole("button", { name: "Submit payment for review" });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText("UPI transaction reference"), {
    target: { value: "TEST12345678" },
  });
  const picker = screen.getByLabelText("Upload payment screenshot");
  const initial = new File(["initial"], "initial.png", { type: "image/png" });
  const replacement = new File(["replacement"], "replacement.png", { type: "image/png" });
  fireEvent.change(picker, { target: { files: [initial] } });
  fireEvent.change(picker, { target: { files: [replacement] } });
  expect(screen.getByAltText("Payment screenshot preview")).toBeInTheDocument();
  fireEvent.click(submit);
  await waitFor(() =>
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Could not upload")),
  );
  expect(upload).toHaveBeenCalledWith(expect.stringMatching(/\.png$/), replacement);
  expect(rpc).not.toHaveBeenCalledWith("submit_managed_visit_payment", expect.anything());
  expect(screen.getByAltText("Payment screenshot preview")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Submit payment for review" }));
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("submit_managed_visit_payment", {
      acceptance: "acceptance-fixture",
      reference: "TEST12345678",
      screenshot: expect.stringMatching(/^seeker-fixture\/acceptance-fixture\/.+\.png$/),
    }),
  );
});

it("does not render payment actions when the booking has no payment", async () => {
  rpc.mockResolvedValue({ data: null });
  const { container } = render(
    <ManagedVisitPayment appointment="free-fixture" admin={false} accepted refresh={vi.fn()} />,
  );
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith("managed_visit_payment_status", {
      appointment: "free-fixture",
    }),
  );
  expect(container).toBeEmptyDOMElement();
  expect(upload).not.toHaveBeenCalled();
});
