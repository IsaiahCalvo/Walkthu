// Walkthru stand-in for Survey's src/services/thumbnailRender.js (KAL-1000).
// Copy area as image takes the page and its marks from the page on screen
// (insert-tools/page-snapshot.ts).
// Walkthru's own file, never synced.

/** Free a canvas's memory now rather than when the browser gets round to it. */
export function releaseCanvas(canvas) {
  if (canvas) { canvas.width = 1; canvas.height = 1; }
}

/** The page as `getPage` gave it, `target` px on its longer side. */
export async function renderPageToCanvas(page, { target }) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: target / Math.max(base.width, base.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const canvasContext = canvas.getContext('2d');
  canvasContext.fillStyle = '#ffffff';
  canvasContext.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext, viewport }).promise;
  return { canvas };
}

/** The marks are on the page already; the caller still frees both. */
export function composeThumbnail(base) {
  const canvas = document.createElement('canvas');
  canvas.width = base.canvas.width;
  canvas.height = base.canvas.height;
  canvas.getContext('2d').drawImage(base.canvas, 0, 0);
  return canvas;
}
