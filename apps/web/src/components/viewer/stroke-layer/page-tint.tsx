"use client";

import { type CSSProperties, type ReactNode, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { markBounds } from "./mark-clipboard";
import "./page-tint.css";

// A highlight tints the words under it. The box that holds a page's marks is
// scaled, so nothing inside it can mix with the page, and a highlight painted
// there fades the words. Each page has a second box laid over it the same way,
// which does mix with it, and the highlights are painted in that one.
const boxes = new Map<string, SVGSVGElement>();
const listeners = new Set<() => void>();

/** The box of a page that mixes with the page, laid over it as its marks are. */
export function PageTintBox({
  pageKey,
  frameStyle,
  boxStyle,
}: {
  pageKey: string;
  frameStyle: CSSProperties;
  boxStyle: CSSProperties;
}) {
  const [probe, setProbe] = useState<HTMLElement | null>(null);
  const host = probe?.closest<HTMLElement>(".survey-pdfjs-page-div");
  const [box, setBox] = useState<SVGSVGElement | null>(null);
  useLayoutEffect(() => {
    if (!box) return;
    boxes.set(pageKey, box);
    listeners.forEach((tell) => tell());
    return () => {
      if (boxes.get(pageKey) === box) boxes.delete(pageKey);
      listeners.forEach((tell) => tell());
    };
  }, [box, pageKey]);
  return (
    <>
      <span ref={setProbe} hidden />
      {host
        ? createPortal(
            <div data-page-tint={pageKey} aria-hidden style={{ ...frameStyle, zIndex: 1, pointerEvents: "none" }}>
              <div style={boxStyle}>
                <svg ref={setBox} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }} />
              </div>
            </div>,
            host,
          )
        : null}
    </>
  );
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** Where this page's highlights are painted, or null where a page has no such box. */
export function usePageTint(pageKey: string) {
  return useSyncExternalStore(subscribe, () => boxes.get(pageKey) ?? null, () => null);
}

/** Its content in the page's own box, or where it stands when there is none. */
export function InPageTint({ box, children }: { box: SVGSVGElement | null; children: ReactNode }) {
  return box ? createPortal(children, box) : <>{children}</>;
}

type Mark = Pick<AnnotationRecord, "id" | "kind" | "stroke">;

/** The highlights that tint what is under them: the highlighter's strokes, and a See-through highlight on words. */
function tints({ kind, stroke }: Pick<Mark, "kind" | "stroke">) {
  if (stroke.textMarkup) return stroke.textMarkup.kind === "highlight" && stroke.textMarkup.overlapMode !== "uniform";
  return kind === "highlighter" && !stroke.text && !stroke.image && !stroke.measure && !stroke.shape;
}

/** A mark that hides the page under it: a picture, a stamp, a Solid highlight, or a box or shape with a fill. */
function hides({ stroke }: Pick<Mark, "stroke">) {
  if (stroke.image || stroke.text?.kind === "stamp" || stroke.textMarkup?.overlapMode === "uniform") return true;
  const look = stroke.shape ?? stroke.text?.format;
  const fill = look?.fillColor;
  return Boolean(fill && fill !== "none" && fill !== "transparent" && (look.fillOpacity ?? 1) >= 0.5);
}

type Box = NonNullable<ReturnType<typeof markBounds>>;
const boundsOf = (stroke: AnnotationStroke) => markBounds(stroke as Parameters<typeof markBounds>[0]);
const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The highlights to paint in the page's own box, by id. One that lies on a
 * picture or a filled shape stays with the marks, over it, or it would be hidden.
 */
export function pageTintIds(marks: readonly Mark[]): ReadonlySet<string> {
  const ids = new Set<string>();
  const under: Box[] = [];
  for (const mark of marks) {
    const covers = hides(mark);
    if (!covers && !tints(mark)) continue;
    const box = boundsOf(mark.stroke);
    if (!box) continue;
    if (covers) under.push(box);
    else if (!under.some((each) => meet(each, box))) ids.add(mark.id);
  }
  return ids;
}

/** Whether a stroke being drawn lies on a mark that hides the page. */
export function liesOnCover(points: readonly { xPct: number; yPct: number }[], marks: readonly Mark[]) {
  if (!points.length) return false;
  const xs = points.map(({ xPct }) => xPct);
  const ys = points.map(({ yPct }) => yPct);
  const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  return marks.some((mark) => {
    const cover = hides(mark) ? boundsOf(mark.stroke) : null;
    return Boolean(cover && meet(cover, box));
  });
}
