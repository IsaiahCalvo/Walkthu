export const PRIVATE_DETAILS_API_CACHE = "private, no-store";
export const PRIVATE_PDF_CACHE = "private, max-age=300";

// Page-1 previews are immutable once finalized and keyed by the source asset
// id, so the browser may keep them. Access is still checked by RLS on every
// miss; "private" keeps shared caches out.
export const PRIVATE_IMMUTABLE_PREVIEW_CACHE =
  "private, max-age=604800, immutable";
// The walkthrough-level preview follows whichever floor is first, which can
// change, so it may only be reused briefly.
export const PRIVATE_SHORT_PREVIEW_CACHE = "private, max-age=30";
