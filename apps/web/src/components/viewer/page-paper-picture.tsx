import { useMemo } from "react";
import { PAPER_TONES, pagePaperMarks } from "@/vendor/survey-viewer/src/utils/blankPagePaper.js";

type PaperTone = { rgb: readonly number[]; thickness: number };
type PaperMark = { kind: string; tone: string; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

/** A Template page's lines in its small picture, the ones the page itself draws. */
export function PagePaperPicture({ paper, width, height }: { paper: string; width: number; height: number }) {
  const paths = useMemo(() => {
    const byKind = new Map<string, { tone: string; dots: boolean; d: string }>();
    for (const mark of pagePaperMarks(paper, { width, height }) as PaperMark[]) {
      const dots = mark.kind !== "line";
      const key = `${mark.tone}:${dots}`;
      const path = byKind.get(key) ?? { tone: mark.tone, dots, d: "" };
      path.d += dots
        ? `M${mark.x} ${height - mark.y}h0`
        : `M${mark.x1} ${height - mark.y1}L${mark.x2} ${height - mark.y2}`;
      byKind.set(key, path);
    }
    return [...byKind.entries()];
  }, [height, paper, width]);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 block h-full w-full" aria-hidden="true">
      {paths.map(([key, { tone, dots, d }]) => {
        const look = ((PAPER_TONES as Record<string, PaperTone>)[tone] ?? PAPER_TONES.rule) as PaperTone;
        return (
          <path
            key={key}
            d={d}
            fill="none"
            stroke={`rgb(${look.rgb.map((part) => Math.round(part * 255)).join(",")})`}
            strokeWidth={dots ? 2.4 : 1.2}
            strokeLinecap={dots ? "round" : "butt"}
          />
        );
      })}
    </svg>
  );
}
