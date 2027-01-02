import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("./AdminContactActions", () => ({ CopyIntakeLink: () => null }));
import { AdminQuickIntake } from "./AdminQuickIntake";
describe("Admin tracked blank form", () => {
  it("prepares a recipient-specific link without claiming it was sent; requires explicit mark sent", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const token = "a".repeat(64);
    rpc.mockImplementation((name: string) =>
      Promise.resolve({
        data:
          name === "admin_prepare_blank_form"
            ? { id, token, expires_at: "2027-02-01T00:00:00Z" }
            : null,
        error: null,
      }),
    );
    render(<AdminQuickIntake />);
    const card = screen.getByText("New Seeker requirement").parentElement!;
    fireEvent.click(within(card).getByText("Share blank form"));
    fireEvent.change(within(card).getByLabelText("Recipient name"), {
      target: { value: "Synthetic Contact" },
    });
    fireEvent.change(within(card).getByLabelText("Recipient phone"), {
      target: { value: "9999990001" },
    });
    fireEvent.click(within(card).getByRole("button", { name: "Prepare tracked form" }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("admin_prepare_blank_form", {
        kind: "blank_seeker",
        recipient_name: "Synthetic Contact",
        recipient_phone: "+919999990001",
      }),
    );
    const url = await within(card).findByLabelText("Tracked form link");
    expect((url as HTMLInputElement).value).toContain("#share=" + id + "." + token);
    expect(rpc).not.toHaveBeenCalledWith("admin_mark_shared_form", expect.anything());
    expect(
      within(card).getByRole("link", { name: "Open WhatsApp draft" }).getAttribute("href"),
    ).toContain("wa.me/919999990001");
    fireEvent.click(within(card).getByRole("button", { name: "Mark sent after sending" }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("admin_mark_shared_form", {
        kind: "blank_seeker",
        form_id: id,
        action: "sent",
      }),
    );
    expect(await within(card).findByRole("button", { name: "Marked sent" })).toBeDisabled();
  });
});
