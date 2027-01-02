import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminEmailAcknowledgement } from "./AdminEmailAcknowledgement";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

describe("Manual email acknowledgement", () => {
  it("does not record a draft and requires an explicit actual reply and evidence", async () => {
    rpc.mockImplementation((name: string) =>
      Promise.resolve({
        data: name === "admin_nimra_email_acknowledgements" ? [] : "reply-id",
        error: null,
      }),
    );
    render(<AdminEmailAcknowledgement acceptanceId="acceptance-id" />);
    await screen.findByText("No email reply recorded.");
    fireEvent.click(screen.getByRole("button", { name: "Record email reply" }));
    const save = screen.getByRole("button", { name: "Save received acknowledgement" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Confirmation subject"), {
      target: { value: "Visit confirmed" },
    });
    fireEvent.change(screen.getByLabelText("Reply received (IST)"), {
      target: { value: "2027-01-02T18:00" },
    });
    fireEvent.change(screen.getByLabelText("Email reference"), {
      target: { value: "sample-message-id" },
    });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("admin_record_nimra_email_acknowledgement", {
        acceptance: "acceptance-id",
        received: "2027-01-02T12:30:00.000Z",
        subject: "Visit confirmed",
        evidence: "sample-message-id",
        explicit_reply: true,
      }),
    );
  });
  it("does not allow new acknowledgement for an acceptance tied to a previous owner", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    render(<AdminEmailAcknowledgement acceptanceId="old" disabled />);
    await screen.findByText("No email reply recorded.");
    expect(screen.queryByRole("button", { name: "Record email reply" })).not.toBeInTheDocument();
  });
});
