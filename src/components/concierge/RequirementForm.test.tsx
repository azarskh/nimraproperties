import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RequirementForm } from "./RequirementForm";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/lib/visual-preview", () => ({ visualPreview: false, visualPreviewNotice: "" }));
it("submits the verified private intake capability instead of asking for missing contact fields", async () => {
  sessionStorage.clear();
  rpc.mockResolvedValue({
    data: { id: "01234567-89ab-4cde-81ab-0123456789ab", reference: "RQ-2027-0100" },
    error: null,
  });
  const onSubmitted = vi.fn();
  const invitation = { id: "01234567-89ab-4cde-81ab-0123456789ac", token: "a".repeat(64) };
  render(<RequirementForm invitation={invitation} onSubmitted={onSubmitted} />);
  fireEvent.change(screen.getByLabelText("I want to"), { target: { value: "rent" } });
  fireEvent.change(screen.getByLabelText("Preferred localities"), { target: { value: "Dhanori" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByText("Use the contact details already verified by Nimra")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: /Nimra may follow up/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save property request" }));
  await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
  expect(rpc).toHaveBeenCalledWith(
    "submit_concierge_linked_intake",
    expect.objectContaining({
      link: invitation.id,
      token: invitation.token,
      consent: true,
      criteria: expect.objectContaining({ purpose: "rent", localities: ["Dhanori"] }),
    }),
  );
  expect(rpc).not.toHaveBeenCalledWith("submit_concierge_requirement", expect.anything());
});
