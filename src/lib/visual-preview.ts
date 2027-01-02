import type { ReleaseMode } from "./release-mode";

declare const __NIMRA_VISUAL_PREVIEW__: boolean;
declare const __NIMRA_RELEASE_MODE__: ReleaseMode;

export const visualPreview =
  typeof __NIMRA_VISUAL_PREVIEW__ !== "undefined" && __NIMRA_VISUAL_PREVIEW__;
export const visualPreviewNotice =
  "This preview uses sample listings. Account access, bookings and payments are disabled.";

export const applicationMode: ReleaseMode =
  typeof __NIMRA_RELEASE_MODE__ !== "undefined" ? __NIMRA_RELEASE_MODE__ : "visual";

export const isolatedReview = applicationMode === "isolated-review";
