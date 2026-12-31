declare const __NIMRA_VISUAL_PREVIEW__: boolean;

export const visualPreview =
  typeof __NIMRA_VISUAL_PREVIEW__ !== "undefined" && __NIMRA_VISUAL_PREVIEW__;
export const visualPreviewNotice =
  "This preview uses sample listings. Account access, bookings and payments are disabled.";
