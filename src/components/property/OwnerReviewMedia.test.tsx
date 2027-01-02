import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OwnerReviewMedia } from "./OwnerReviewMedia";

const api = vi.hoisted(() => ({
  getOwnerReviewPhotos: vi.fn(),
  getOwnerReviewVideos: vi.fn(),
  removeOwnerReviewPhoto: vi.fn(),
  verifyOwnerReviewWalkthrough: vi.fn(),
  getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/owner-review.functions", () => ({
  ...api,
  categorizeOwnerReviewPhoto: vi.fn(),
  uploadOwnerReviewPhoto: vi.fn(),
  getAuthenticatedOwnerReviewVideos: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: api.getSession },
    rpc: api.rpc,
    storage: { from: () => ({ upload: api.upload, remove: api.remove }) },
  },
}));
vi.mock("@/lib/walkthrough.functions", () => ({
  verifyOwnerReviewWalkthrough: api.verifyOwnerReviewWalkthrough,
}));

it("shows private pending and approved walkthroughs and removes a photo without deleting storage", async () => {
  const token = "a".repeat(64);
  api.getOwnerReviewPhotos
    .mockResolvedValueOnce([
      { path: "photo-1", category: "Other", url: "https://example.test/photo" },
    ])
    .mockResolvedValue([]);
  api.getOwnerReviewVideos.mockResolvedValue([
    { status: "pending", duration_ms: 2000, url: "https://example.test/pending" },
    { status: "approved", duration_ms: 2000, url: "https://example.test/approved" },
  ]);
  api.removeOwnerReviewPhoto.mockResolvedValue({ saved: true, revision: 2 });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  try {
    const { container } = render(
      <OwnerReviewMedia
        review="review-id"
        token={token}
        editable
        onBusy={vi.fn()}
        revision={1}
        onRevision={vi.fn()}
      />,
    );
    expect(await screen.findByText("Pending review")).toBeTruthy();
    expect(await screen.findByText("Approved walkthrough")).toBeTruthy();
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(screen.queryByLabelText(/Add or replace walkthrough/)).toBeNull();
    expect(api.getOwnerReviewVideos).toHaveBeenCalledWith({ data: { review: "review-id", token } });
    fireEvent.click(await screen.findByRole("button", { name: "Remove photo 1" }));
    await waitFor(() =>
      expect(api.removeOwnerReviewPhoto).toHaveBeenCalledWith({
        data: { review: "review-id", token, object_path: "photo-1", expected_revision: 1 },
      }),
    );
    expect(await screen.findByText("No photos saved yet.")).toBeTruthy();
  } finally {
    confirm.mockRestore();
  }
});

it("uploads MP4 only from a linked signed-in Owner and advances the exact review revision", async () => {
  const token = "a".repeat(64);
  api.getOwnerReviewPhotos.mockResolvedValue([]);
  api.getOwnerReviewVideos.mockResolvedValue([]);
  api.getSession.mockResolvedValue({
    data: { session: { access_token: "session", user: { id: "owner-id" } } },
    error: null,
  });
  api.rpc.mockResolvedValue({ data: true, error: null });
  api.upload.mockResolvedValue({ error: null });
  api.verifyOwnerReviewWalkthrough.mockResolvedValue({ revision: 4 });
  const onRevision = vi.fn();
  const { container } = render(
    <OwnerReviewMedia
      review="review-id"
      token={token}
      editable
      onBusy={vi.fn()}
      revision={3}
      onRevision={onRevision}
    />,
  );
  const input = await screen.findByLabelText(/Add or replace walkthrough/);
  fireEvent.change(input, {
    target: { files: [new File(["test-video"], "test.mp4", { type: "video/mp4" })] },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save video to draft" }));
  await waitFor(() => expect(onRevision).toHaveBeenCalledWith(4));
  expect(api.verifyOwnerReviewWalkthrough).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        review: "review-id",
        expected_revision: 3,
        path: expect.stringMatching(/^owner-id\//),
      }),
      headers: { Authorization: "Bearer session" },
    }),
  );
  expect(api.upload).toHaveBeenCalledTimes(1);
  expect(container.querySelectorAll("form")).toHaveLength(0);
});
