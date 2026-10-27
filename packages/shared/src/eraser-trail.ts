/** A local visual only. Frames stop when the short trail has faded. */
export function createEraserTrail(surface: Element) {
  const doc = surface.ownerDocument, view = doc.defaultView!;
  const ns = "http://www.w3.org/2000/svg";
  let svg: SVGSVGElement | undefined, frame = 0;
  let points: { x: number; y: number; time: number }[] = [];
  const paint = () => {
    frame = 0;
    const now = view.performance.now();
    points = points.filter(point => now - point.time < 240);
    if (!points.length) { svg?.remove(); svg = undefined; return; }
    if (!svg) {
      svg = doc.createElementNS(ns, "svg");
      svg.dataset.eraserTrail = "true";
      svg.setAttribute("aria-hidden", "true");
      svg.style.cssText = "position:fixed;pointer-events:none;z-index:2147483646;overflow:hidden;";
      doc.body.append(svg);
    }
    const rect = surface.getBoundingClientRect();
    Object.assign(svg.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    const segments = points.slice(1).map((point, index) => {
      const previous = points[index], strength = Math.max(0, 1 - (now - point.time) / 240);
      const path = doc.createElementNS(ns, "path");
      path.setAttribute("d", `M${previous.x - rect.left} ${previous.y - rect.top}L${point.x - rect.left} ${point.y - rect.top}`);
      path.setAttribute("stroke", "#aaa"); path.setAttribute("stroke-width", String(16 * strength));
      path.setAttribute("stroke-opacity", String(.33 * strength)); path.setAttribute("stroke-linecap", "round");
      return path;
    });
    svg.replaceChildren(...segments);
    frame = view.requestAnimationFrame(paint);
  };
  return {
    append(x: number, y: number) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      points.push({ x, y, time: view.performance.now() });
      if (points.length > 32) points.splice(0, points.length - 32);
      if (!frame) frame = view.requestAnimationFrame(paint);
    },
    clear() {
      if (frame) view.cancelAnimationFrame(frame);
      frame = 0; points = []; svg?.remove(); svg = undefined;
    },
  };
}
