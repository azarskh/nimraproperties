import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WalkthroughPanel } from "./WalkthroughPanel";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: { signedUrl: "https://example.test/video" } }),
      }),
    },
  },
}));
vi.mock("@/lib/walkthrough.functions", () => ({ verifyWalkthroughUpload: vi.fn() }));
it("shows saved video without upload or moderation controls in admin View mode", async () => {
  rpc.mockResolvedValue({
    data: [
      { id: "approved", status: "approved", path: "approved.mp4", duration_ms: 68000, note: null },
      { id: "pending", status: "pending", path: "pending.mp4", duration_ms: 40000, note: null },
    ],
    error: null,
  });
  const { container, rerender } = render(<WalkthroughPanel property="one" admin readOnly />);
  expect(await screen.findByText(/68 seconds/)).toBeTruthy();
  expect(container.querySelectorAll("video")).toHaveLength(2);
  expect(container.querySelector("input[type=file]")).toBeNull();
  expect(screen.queryByText("Confirm video decision")).toBeNull();
  rerender(<WalkthroughPanel property="one" admin />);
  expect(screen.getByRole("button", { name: "Save video" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Confirm video decision" })).toBeTruthy();
  expect(rpc.mock.calls.every(([name]) => name === "property_walkthrough_review")).toBe(true);
});
