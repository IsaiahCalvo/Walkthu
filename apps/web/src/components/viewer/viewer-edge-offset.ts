// Wheel and pointer springs compose independently, including during zoom return.
export function setViewerEdgeOffset(layer: HTMLElement | null, owner: "wheel" | "pan" | "pinch", x: number, y: number) {
  if (!layer) return;
  layer.style.setProperty(`--${owner}-edge-x`, `${x}px`);
  layer.style.setProperty(`--${owner}-edge-y`, `${y}px`);
  layer.style.translate = "calc(var(--wheel-edge-x, 0px) + var(--pan-edge-x, 0px) + var(--pinch-edge-x, 0px)) calc(var(--wheel-edge-y, 0px) + var(--pan-edge-y, 0px) + var(--pinch-edge-y, 0px))";
}
