import { installCanvasTouchNavigation } from "@walkthrough/shared";
import type { Viewport } from "@blocksuite/std/gfx";
import { NOTES_ZOOM_MIN, NOTES_ZOOM_MAX } from "./canvas-session";

export function installNotesTouchNavigation(host: HTMLElement, viewport: Viewport,
  canNavigate: () => boolean, cancelGesture: () => void): () => void {
  return installCanvasTouchNavigation(host, {
    minScale: NOTES_ZOOM_MIN * viewport.viewScale,
    maxScale: NOTES_ZOOM_MAX * viewport.viewScale,
    canNavigate,
    onPinchStart: cancelGesture,
    getTransform: () => {
      const scale = viewport.zoom * viewport.viewScale;
      return { scale, tx: -viewport.viewportX * scale, ty: -viewport.viewportY * scale };
    },
    applyTransform: ({ scale, tx, ty }) => {
      const rect = host.getBoundingClientRect();
      viewport.setViewport(scale / viewport.viewScale,
        [(rect.width / 2 - tx) / scale, (rect.height / 2 - ty) / scale], false);
    },
  });
}
