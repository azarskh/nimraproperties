import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { recordSharedFormOpen, useBlankFormTracking } from "./shared-form-tracking";
const rpc = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/lib/visual-preview", () => ({ visualPreview: false }));
it("only records actual private capabilities and does not interpret a generic copied link as tracked", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const token = "a".repeat(64);
  recordSharedFormOpen("owner_review", id, "wrong");
  expect(rpc).not.toHaveBeenCalled();
  recordSharedFormOpen("owner_review", id, token);
  expect(rpc).toHaveBeenCalledWith("record_shared_form_open", {
    kind: "owner_review",
    form_id: id,
    token,
  });
  window.history.replaceState(null, "", "#unrelated");
  const generic = renderHook(() => useBlankFormTracking("blank_owner"));
  generic.unmount();
  expect(rpc).toHaveBeenCalledTimes(1);
  window.history.replaceState(null, "", "#share=" + id + "." + token);
  const tracked = renderHook(() => useBlankFormTracking("blank_owner"));
  expect(rpc).toHaveBeenCalledWith("record_blank_form_open", {
    kind: "blank_owner",
    form_id: id,
    token,
  });
  tracked.unmount();
  window.history.replaceState(null, "", "/");
});

it("binds a successful submission only to the issued invite with its private receipt proof", async () => {
  rpc.mockClear();
  const invite = "11111111-1111-4111-8111-111111111111";
  const receipt = "22222222-2222-4222-8222-222222222222";
  const inviteToken = "a".repeat(64),
    receiptSecret = "b".repeat(64);
  window.history.replaceState(null, "", "/");
  const generic = renderHook(() => useBlankFormTracking("blank_seeker"));
  expect(await generic.result.current(receipt, receiptSecret)).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
  generic.unmount();
  window.history.replaceState(null, "", "#share=" + invite + "." + inviteToken);
  const linked = renderHook(() => useBlankFormTracking("blank_seeker"));
  rpc.mockResolvedValueOnce({ data: true, error: null });
  expect(await linked.result.current(receipt, receiptSecret)).toBe(true);
  expect(rpc).toHaveBeenCalledWith("bind_blank_form_submission", {
    form_id: invite,
    invite_token: inviteToken,
    receipt_id: receipt,
    receipt_secret: receiptSecret,
  });
  rpc.mockRejectedValueOnce(new Error("offline"));
  expect(await linked.result.current(receipt, receiptSecret)).toBe(false);
  linked.unmount();
  window.history.replaceState(null, "", "/");
});
