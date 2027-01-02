import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { OwnerAccountAccess } from "@/components/admin/OwnerAccountAccess";

const api = vi.hoisted(() => ({ rpc: vi.fn(), auth: { getSession: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: api }));
vi.mock("@/components/admin/AdminContactActions", () => ({
  AdminContactActions: ({ message }: { message?: string }) =>
    message ? <output>{message}</output> : null,
}));
vi.mock("@/lib/owner-activation.functions", () => ({ prepareOwnerRecovery: vi.fn() }));
const base = {
  id: "owner-1",
  user: "owner-1",
  name: "Owner",
  email: "owner@example.invalid",
  phone: "9999990001",
  alternate: null,
  address: null,
  active: true,
  reload: vi.fn(async () => {}),
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  api.rpc.mockImplementation((name: string) =>
    Promise.resolve({
      data:
        name === "admin_owner_delete_blocker"
          ? "Linked business history. Deactivate instead."
          : null,
      error: null,
    }),
  );
});
it("allows self-registered Owner contact edits but not sign-in email changes or linked deletion", async () => {
  render(<OwnerAccountAccess {...base} />);
  await screen.findByText("Linked business history. Deactivate instead.");
  expect(screen.getByRole("button", { name: "Delete Owner" })).toBeDisabled();
  fireEvent.click(screen.getByText("Edit Owner details"));
  expect(screen.getByLabelText(/Email/)).toHaveAttribute("readonly");
  fireEvent.change(screen.getByLabelText("Owner name"), { target: { value: "Updated Owner" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Owner details" }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith(
      "admin_update_owner_record",
      expect.objectContaining({
        target: base.id,
        owner_name: "Updated Owner",
        owner_email: base.email,
      }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Deactivate Owner" }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("admin_set_owner_active", {
      target: base.id,
      active: false,
    }),
  );
});
it("does not offer private setup or recovery links while deactivated", async () => {
  render(<OwnerAccountAccess {...base} active={false} />);
  expect(screen.queryByRole("button", { name: /Prepare password reset/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reactivate Owner" }));
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("admin_set_owner_active", {
      target: base.id,
      active: true,
    }),
  );
});
it("requires typed confirmation before permanently deleting a verified empty contact", async () => {
  api.rpc.mockResolvedValue({ data: null, error: null });
  render(<OwnerAccountAccess {...base} user={null} />);
  const remove = screen.getByRole("button", { name: "Delete Owner" });
  await waitFor(() => expect(remove).toBeEnabled());
  fireEvent.click(remove);
  const permanent = await screen.findByRole("button", { name: "Permanently delete" });
  expect(permanent).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Type DELETE"), { target: { value: "DELETE" } });
  expect(permanent).toBeEnabled();
  fireEvent.click(permanent);
  await waitFor(() =>
    expect(api.rpc).toHaveBeenCalledWith("admin_delete_owner_record", {
      target: base.id,
      confirmation: "DELETE",
    }),
  );
});

it("combines a verified setup link with the current review without replacing the review token", async () => {
  const draftId = crypto.randomUUID();
  const reviewId = crypto.randomUUID();
  const inviteId = crypto.randomUUID();
  api.rpc.mockImplementation(async (rpc: string) => ({
    error: null,
    data:
      rpc === "admin_prepare_owner_account_invite"
        ? { id: inviteId, token: "a".repeat(64) }
        : rpc === "admin_concierge_listing_status"
          ? {
              id: reviewId,
              expires_at: "2099-01-01",
              recoverable: true,
              stale: false,
              revoked: false,
              recipient_changed: false,
            }
          : rpc === "admin_get_concierge_listing_review_link"
            ? { id: reviewId, token: "b".repeat(64), version: 1 }
            : "Linked record",
  }));
  render(
    <OwnerAccountAccess {...base} user={null} drafts={[{ id: draftId, title: "Current draft" }]} />,
  );
  fireEvent.click(screen.getByLabelText(/verified this contact/i));
  fireEvent.click(screen.getByRole("button", { name: /prepare one-time account setup link/i }));
  await screen.findByText("Prepare account and property review message");
  fireEvent.change(screen.getByLabelText("Draft with a current private review link"), {
    target: { value: draftId },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add existing review link" }));
  const message = await screen.findByText(/1\. Recommended/);
  expect(message).toHaveTextContent("/owner-account/" + inviteId);
  expect(message).toHaveTextContent("/listing-review/" + reviewId);
  expect(api.rpc).toHaveBeenCalledWith("admin_get_concierge_listing_review_link", {
    property: draftId,
    expected_review: reviewId,
    prepare_legacy: false,
  });
});
