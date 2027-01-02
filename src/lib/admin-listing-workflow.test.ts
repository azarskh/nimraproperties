import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
import {
  listingOriginLabel,
  publicationBlocker,
  type ListingWorkflow,
} from "./admin-listing-workflow";
const valid: ListingWorkflow = {
  origin: "owner_submitted",
  terms_ready: true,
  review_unresolved: false,
  has_review: false,
  review_has_changes: false,
};
describe("Admin listing publication", () => {
  it("permits manual publication after Owner submission or assisted consent, without requiring a private review", () => {
    expect(publicationBlocker(valid, 10000)).toBeNull();
    expect(
      publicationBlocker({ ...valid, origin: "admin_assisted", has_review: true }, 10000),
    ).toBeNull();
    expect(listingOriginLabel(valid.origin)).toBe("Submitted by Owner");
  });
  it("denies missing genuine consent, unresolved actual corrections, missing price or failed checks", () => {
    expect(publicationBlocker({ ...valid, terms_ready: false }, 10000)).toContain(
      "genuine terms consent",
    );
    expect(publicationBlocker({ ...valid, review_unresolved: true }, 10000)).toContain(
      "requested corrections",
    );
    expect(publicationBlocker(valid, 0)).toContain("asking price");
    expect(publicationBlocker(null, 10000)).toContain("unavailable");
    expect(listingOriginLabel(undefined)).toBe("Application origin not verified");
  });
});
