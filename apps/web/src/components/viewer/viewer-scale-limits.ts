import { MAX_SCALE } from "./viewer-transform";

export function viewerMaximumScale() {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse) and (max-width: 768px)").matches ? 8 : MAX_SCALE;
}
