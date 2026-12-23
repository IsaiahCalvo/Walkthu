import { STAMP_BOX_PT, STAMP_FONT_PX, stampLayout } from "@/lib/stamp-layout";
import { STAMP_COLOR } from "./stamp-tool";

/** A stamp drawn as it lands on the page, with `pad` pt of room for its border. */
export function StampDrawing({ text, className, pad = 0 }: { text: string; className?: string; pad?: number }) {
  const { width, height } = STAMP_BOX_PT;
  const { lines, fontSize, lineStep, border } = stampLayout(text, width, height, STAMP_FONT_PX);
  const first = height / 2 - ((lines.length - 1) * lineStep) / 2;
  return (
    <svg
      className={className}
      viewBox={`${-pad} ${-pad} ${width + pad * 2} ${height + pad * 2}`}
      overflow="visible"
      aria-hidden="true"
    >
      <rect width={width} height={height} fill="none" stroke={STAMP_COLOR} strokeWidth={border} />
      {lines.map((line, index) => (
        <text
          key={line}
          x={width / 2}
          y={first + index * lineStep}
          fill={STAMP_COLOR}
          fontSize={fontSize}
          fontFamily="Helvetica"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {line}
        </text>
      ))}
    </svg>
  );
}
