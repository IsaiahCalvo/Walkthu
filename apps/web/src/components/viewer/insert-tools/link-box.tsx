import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { LINK_BORDER_PT, LINK_FILL, linkBorder, linkUnderline } from "@/lib/link-marks";
import type { LinkStyle } from "@/lib/survey-tool-marks";
import { readLinkLastLook } from "@/vendor/survey-viewer/src/utils/linkTool.js";
import { ptToPagePx } from "../markup-units";

/** The look the next link will have: the last one's style and colour. */
export function linkPreviewLook(): Pick<AnnotationStroke, "color" | "widthPx" | "link" | "shape"> {
  const { style, color } = readLinkLastLook() as { style: LinkStyle; color: string };
  return {
    color,
    widthPx: ptToPagePx(LINK_BORDER_PT),
    shape: { kind: "rect", ...LINK_FILL },
    link: { kind: "url", href: "https://", style },
  };
}

/** A Hyperlink mark, drawn as Survey draws it. */
export function LinkBox({
  stroke,
  width,
  height,
}: {
  stroke: AnnotationStroke;
  width: number;
  height: number;
}) {
  const border = linkBorder(stroke);
  const ring = stroke.points.map(({ xPct, yPct }) => ({ x: xPct * width, y: yPct * height }));
  if (!border || ring.length < 4) return null;
  const outline = `M ${ring.slice(0, 4).map(({ x, y }) => `${x} ${y}`).join(" L ")} Z`;
  const bottom = border.style === "underline" ? linkUnderline(ring) : null;
  const boxed = border.style === "box" || border.style === "dashed";
  return (
    <>
      <path
        data-link-style={border.style}
        d={outline}
        fill={stroke.shape?.fillColor ?? LINK_FILL.fillColor}
        fillOpacity={stroke.shape?.fillOpacity ?? LINK_FILL.fillOpacity}
        stroke={boxed ? stroke.color : "none"}
        strokeOpacity={stroke.opacity}
        strokeWidth={stroke.widthPx}
        strokeDasharray={border.dash}
        style={{ pointerEvents: "none" }}
      />
      {bottom ? (
        <line
          x1={bottom[0].x}
          y1={bottom[0].y}
          x2={bottom[1].x}
          y2={bottom[1].y}
          stroke={stroke.color}
          strokeOpacity={stroke.opacity}
          strokeWidth={stroke.widthPx}
          style={{ pointerEvents: "none" }}
        />
      ) : null}
    </>
  );
}
