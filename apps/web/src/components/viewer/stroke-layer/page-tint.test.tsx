// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { DrawnMark } from "./drawn-mark";
import { PageTintBox, liesOnCover, pageTintIds, usePageTint } from "./page-tint";

afterEach(cleanup);

const at = (x: number, y: number) => ({ xPct: x, yPct: y });
const line = (from: number, to: number, more: Partial<AnnotationStroke> = {}) => {
  const points = [at(from, from), at(to, to)];
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    color: "#facc15",
    opacity: 1,
    widthPx: 12,
    ...more,
  } as AnnotationStroke;
};
const mark = (id: string, kind: "pen" | "highlighter", stroke: AnnotationStroke) => ({ id, kind, stroke });
const filled = (fillOpacity: number) => line(0.4, 0.6, { shape: { kind: "rect", fillColor: "#ff0000", fillOpacity } });

describe("a highlight tints the page", () => {
  it("takes highlighter ink and See-through text highlights, and no other mark", () => {
    const words = { kind: "highlight", quads: [] } as unknown as AnnotationStroke["textMarkup"];
    const ids = pageTintIds([
      mark("ink", "highlighter", line(0.1, 0.2)),
      mark("pen", "pen", line(0.1, 0.2)),
      mark("words", "highlighter", line(0.1, 0.2, { textMarkup: words })),
      mark("solid", "highlighter", line(0.7, 0.8, { textMarkup: { ...words!, overlapMode: "uniform" } })),
      mark("under", "highlighter", line(0.1, 0.2, { textMarkup: { ...words!, kind: "underline" } })),
    ]);
    expect([...ids]).toEqual(["ink", "words"]);
  });

  it("stays with the marks where it lies on a filled shape, but not under one", () => {
    expect([...pageTintIds([mark("a", "highlighter", line(0.3, 0.5)), mark("box", "pen", filled(1))])]).toEqual(["a"]);
    expect(pageTintIds([mark("box", "pen", filled(1)), mark("a", "highlighter", line(0.3, 0.5))]).size).toBe(0);
    expect(pageTintIds([mark("box", "pen", filled(0.2)), mark("a", "highlighter", line(0.3, 0.5))]).size).toBe(1);
    expect(liesOnCover([at(0.5, 0.5)], [mark("box", "pen", filled(1))])).toBe(true);
    expect(liesOnCover([at(0.1, 0.1)], [mark("box", "pen", filled(1))])).toBe(false);
  });

  it("paints the ink in the page's own box and leaves the mark, unseen, to be picked", () => {
    function Marks() {
      const tint = usePageTint("p1");
      return (
        <svg>
          <DrawnMark
            annotation={{ id: "a", kind: "highlighter" }}
            stroke={line(0.1, 0.2)}
            pageRect={{ w: 100, h: 100 }}
            pageSizePt={null}
            unitScale={1}
            tint={tint}
          />
        </svg>
      );
    }
    render(
      <div className="survey-pdfjs-page-div" data-testid="page">
        <div>
          <PageTintBox pageKey="p1" frameStyle={{}} boxStyle={{}} />
          <Marks />
        </div>
      </div>,
    );
    const tint = screen.getByTestId("page").querySelector("[data-page-tint='p1']")!;
    expect(tint.parentElement).toBe(screen.getByTestId("page"));
    const saved = document.querySelectorAll("[data-annotation-id='a']");
    expect(saved).toHaveLength(1);
    expect(saved[0]!.parentElement!.getAttribute("opacity")).toBe("0");
    expect(tint.querySelector("path")!.getAttribute("d")).toBe(saved[0]!.getAttribute("d"));
    expect(tint.querySelector("[data-annotation-id]")).toBeNull();
  });
});
