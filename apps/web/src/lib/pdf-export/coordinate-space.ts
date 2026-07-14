// Coordinate-space conversion for the PDF-native export bake pipeline.
//
// Walkthrough stores every annotation in PERCENT-OF-PAGE space: xPct/yPct in
// [0, 1] with the origin at the TOP-LEFT of the page AS THE USER SEES IT (the
// on-screen, rotation-applied page). PDF annotation dictionaries, by contrast,
// live in the page's UNROTATED user space (1/72 inch) with the origin at the
// BOTTOM-LEFT of the page box. Three transforms therefore separate the two
// spaces:
//
//   1. Y-flip           — screen-Y grows downward, PDF-Y grows upward.
//   2. /Rotate undo     — a page with /Rotate 90/180/270 is displayed rotated,
//                         so the user's "top-left" is NOT the page box's
//                         top-left. We must rotate the point back into
//                         unrotated user space or baked annotations land
//                         transposed on rotated pages.
//   3. Box-origin shift — pdf.js renders (and the user draws) against the page
//                         box = CropBox ∩ MediaBox (`page.view`), whose lower-
//                         left corner is `(xPt, yPt)`, NOT necessarily (0,0).
//                         pdf.js's PageViewport folds that origin into its
//                         transform, so its convertToPdfPoint returns points
//                         offset by (xPt, yPt). We add the same offset or every
//                         annotation on a cropped page (or one with a non-zero
//                         MediaBox origin) lands shifted off the drawing.
// These transforms keep exported geometry pinned to the displayed page for
// rotated, cropped, and non-zero-origin PDFs.

/** A PDF /Rotate value, always normalized to one of 0/90/180/270. */
export type PageRotation = 0 | 90 | 180 | 270;

/**
 * The page's drawing box in PDF points: the width/height and lower-left origin
 * of the box pdf.js renders against — the CropBox intersected with the
 * MediaBox (pdf.js `page.view`), computed from pdf-lib's separate raw boxes.
 * `xPt`/`yPt` are the box's lower-left corner in unrotated user space and
 * default to 0 (the common case where CropBox == MediaBox with origin (0,0)).
 */
export type MediaBoxSize = {
  widthPt: number;
  heightPt: number;
  xPt?: number;
  yPt?: number;
};

export type PdfPageBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Match pdf.js `Page.view`: positive CropBox ∩ MediaBox, else MediaBox. */
export function displayedPageBox(
  mediaBox: PdfPageBox,
  cropBox: PdfPageBox,
): MediaBoxSize {
  const left = Math.max(mediaBox.x, cropBox.x);
  const bottom = Math.max(mediaBox.y, cropBox.y);
  const right = Math.min(
    mediaBox.x + mediaBox.width,
    cropBox.x + cropBox.width,
  );
  const top = Math.min(
    mediaBox.y + mediaBox.height,
    cropBox.y + cropBox.height,
  );
  if (right > left && top > bottom) {
    return {
      widthPt: right - left,
      heightPt: top - bottom,
      xPt: left,
      yPt: bottom,
    };
  }
  return {
    widthPt: mediaBox.width,
    heightPt: mediaBox.height,
    xPt: mediaBox.x,
    yPt: mediaBox.y,
  };
}

/** A point in percent-of-(displayed)-page space; each component in [0, 1]. */
export type PctPoint = { xPct: number; yPct: number };

/** A point in unrotated PDF user space (points, bottom-left origin). */
export type PdfPoint = { x: number; y: number };

/**
 * The size of the page AS DISPLAYED (rotation applied). For 90/270 rotations
 * the displayed width/height are swapped relative to the media box.
 */
export type DisplaySize = { widthPt: number; heightPt: number };

/** Normalize any numeric /Rotate to the canonical 0/90/180/270. */
export function normalizePageRotation(rotate: number | null | undefined): PageRotation {
  const raw = Number.isFinite(rotate) ? Math.round(Number(rotate)) : 0;
  const mod = ((raw % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

/** Displayed page size given the media box and its /Rotate. */
export function displaySizeForPage(
  media: MediaBoxSize,
  rotation: PageRotation,
): DisplaySize {
  if (rotation === 90 || rotation === 270) {
    return { widthPt: media.heightPt, heightPt: media.widthPt };
  }
  return { widthPt: media.widthPt, heightPt: media.heightPt };
}

/**
 * Convert a percent-of-displayed-page point into unrotated PDF user-space
 * points. Handles the Y-flip, the inverse of the page's /Rotate, and the page
 * box's origin so the written annotation lands where the user drew it on
 * rotated AND cropped pages.
 *
 * The math: place the point in DISPLAY space (top-left origin, points), map it
 * back to box-relative coordinates by undoing the rotation the viewer applied,
 * Y-flip into bottom-left-origin coordinates, then translate by the box's
 * lower-left origin `(xPt, yPt)`.
 */
export function pctPointToPdfPoint(
  point: PctPoint,
  media: MediaBoxSize,
  rotation: PageRotation,
): PdfPoint {
  const display = displaySizeForPage(media, rotation);
  // Point in displayed space, top-left origin, Y-down, in points.
  const dx = point.xPct * display.widthPt;
  const dy = point.yPct * display.heightPt;

  // Undo the viewer's /Rotate to recover box-relative coordinates, still
  // top-left origin / Y-down. The branches below match pdf.js
  // PageViewport.convertToPdfPoint exactly (verified for /Rotate 0/90/180/270
  // against a [0,0,W,H] box), so baked annotations land where the user drew
  // them on screen.
  let mx: number;
  let my: number;
  switch (rotation) {
    case 90:
      // display (W=boxH, H=boxW): box-x grows with display-y,
      // box-y grows as display-x shrinks from the right.
      mx = dy;
      my = display.widthPt - dx;
      break;
    case 180:
      mx = display.widthPt - dx;
      my = display.heightPt - dy;
      break;
    case 270:
      mx = display.heightPt - dy;
      my = dx;
      break;
    default:
      mx = dx;
      my = dy;
      break;
  }

  // Y-flip within the box (box top-left / Y-down → box bottom-left / Y-up),
  // then translate by the box's lower-left origin. This additive origin shift
  // matches pdf.js's transform for a non-(0,0) `page.view` (verified: max err 0
  // vs convertToPdfPoint across 0/90/180/270 for a cropped, offset box).
  return {
    x: mx + (media.xPt ?? 0),
    y: media.heightPt - my + (media.yPt ?? 0),
  };
}

/**
 * Convert a percent-of-displayed-page RECT (leftPct/topPct/widthPct/heightPct,
 * top-left origin) into an axis-aligned PDF rect [x1,y1,x2,y2] in unrotated
 * user space. The four displayed corners are each mapped through
 * pctPointToPdfPoint and then bounded, so the result is correct under any
 * /Rotate even though the box itself is stored axis-aligned in display space.
 */
export function pctRectToPdfRect(
  rect: { leftPct: number; topPct: number; widthPct: number; heightPct: number },
  media: MediaBoxSize,
  rotation: PageRotation,
): { x1: number; y1: number; x2: number; y2: number } {
  const corners: PctPoint[] = [
    { xPct: rect.leftPct, yPct: rect.topPct },
    { xPct: rect.leftPct + rect.widthPct, yPct: rect.topPct },
    { xPct: rect.leftPct + rect.widthPct, yPct: rect.topPct + rect.heightPct },
    { xPct: rect.leftPct, yPct: rect.topPct + rect.heightPct },
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const corner of corners) {
    const p = pctPointToPdfPoint(corner, media, rotation);
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { x1: minX, y1: minY, x2: maxX, y2: maxY };
}
