import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { OwnerAccountAccess } from "@/components/admin/OwnerAccountAccess";

const api = vi.hoisted(() => ({ rpc: vi.fn(), auth: { getSession: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: api }));
vi.mock("@/components/admin/AdminContactActions", () => ({ AdminContactActions: () => null }));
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
