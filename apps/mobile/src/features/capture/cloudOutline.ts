import { buildCloudRenderPaths } from "../../../../web/src/vendor/survey-viewer/src/utils/pdfAnnotationAppearance.js";
import type { MarkPoint, MarkStroke } from "./marks";

// Use the same revision cloud engine as the PDF renderer. Both the native
// canvas and hit tests consume the same sampled curves in page fractions.
export function cloudOutline(stroke: MarkStroke, width: number, height: number) {
  if (stroke.lineStyle !== "cloud" || stroke.shape?.kind !== "rect" ||
      stroke.points.length !== 5 || !(width > 0 && height > 0)) return null;
  const corners = stroke.points.slice(0, 4).map(p => ({ x: p.xPct * width, y: p.yPct * height }));
  const commands = buildCloudRenderPaths(corners, 2, stroke.widthPx, 1, "rect", { fill: false })?.outline;
  if (!commands?.length) return null;
  const paths: MarkPoint[][] = [];
  let path: MarkPoint[] = [];
  for (const command of commands) {
    if (command[0] === "M") {
      path = [];
      paths.push(path);
    }
    const start = path[path.length - 1];
    if (command[0] === "M" || command[0] === "L") {
      path.push({ xPct: command[1] / width, yPct: command[2] / height });
    } else if (command[0] === "C" && start) {
      for (let i = 1; i <= 6; i++) {
        const t = i / 6, u = 1 - t;
        const at = (a: number, b: number, c: number) => 3 * u * u * t * a + 3 * u * t * t * b + t ** 3 * c;
        path.push({
          xPct: start.xPct * u ** 3 + at(command[1], command[3], command[5]) / width,
          yPct: start.yPct * u ** 3 + at(command[2], command[4], command[6]) / height,
        });
      }
    } else if (command[0] === "Z" && path[0]) path.push(path[0]);
  }
  return paths.length ? paths : null;
}
