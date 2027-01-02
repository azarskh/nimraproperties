import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OwnerReviewMedia } from "./OwnerReviewMedia";

const api = vi.hoisted(() => ({
  getOwnerReviewPhotos: vi.fn(),
  getOwnerReviewVideos: vi.fn(),
  removeOwnerReviewPhoto: vi.fn(),
}));
vi.mock("@/lib/owner-review.functions", () => ({
  ...api,
  categorizeOwnerReviewPhoto: vi.fn(),
  uploadOwnerReviewPhoto: vi.fn(),
  getAuthenticatedOwnerReviewVideos: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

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
