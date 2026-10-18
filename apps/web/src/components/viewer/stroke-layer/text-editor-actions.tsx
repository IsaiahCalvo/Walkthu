"use client";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { SurveyIcon } from "../survey/SurveyIcon";
import {
  placeBesideMark,
  visibleAreaInHost,
} from "../survey/utils/pageAnchoredControls";
import type { TextBoxDraft } from "./text-box-geometry";
import { calloutSegments } from "./callout-geometry";
import { textBoxPoints } from "./text-box-geometry";
import {
  inversePageViewPoint,
  pageViewFromElement,
  pageViewMatrix,
  pageViewSize,
} from "@/lib/page-view-transform";

export function TextEditorActions({
  inputRef,
  draft,
  width,
  height,
  fontSize,
  scale,
  onCommit,
  onCancel,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  draft: TextBoxDraft;
  width: number;
  height: number;
  fontSize: number;
  scale: number;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const [placement, setPlacement] = useState<{
    host: HTMLElement;
    left: number;
    top: number;
    side: string;
  } | null>(null);
  const side = useRef<string | null>(null);
  useLayoutEffect(() => {
    const host = inputRef.current?.closest<HTMLElement>("[data-page-key]");
    if (!host || draft.placing) return;
    const measure = () => {
      const view = pageViewFromElement(host),
        controlSize = pageViewSize(96 * scale, 44 * scale, view);
      let area = visibleAreaInHost(host, 6 * scale);
      if (view.rotation || view.mirrorH || view.mirrorV) {
        const raw = visibleAreaInHost(host, 0);
        if (raw) {
          const corners = [
            { x: raw.left / width, y: raw.top / height },
            { x: raw.right / width, y: raw.top / height },
            { x: raw.right / width, y: raw.bottom / height },
            { x: raw.left / width, y: raw.bottom / height },
          ].map((p) => inversePageViewPoint(p, view));
          area = {
            left: Math.min(...corners.map((p) => p.x)) * width + 6 * scale,
            right: Math.max(...corners.map((p) => p.x)) * width - 6 * scale,
            top: Math.min(...corners.map((p) => p.y)) * height + 6 * scale,
            bottom: Math.max(...corners.map((p) => p.y)) * height - 6 * scale,
          };
        }
      }
      const points = textBoxPoints(
        { ...draft.box, height: draft.box.height + fontSize * 0.35 },
        width,
        height,
      ).map((p) => ({ x: p.xPct * width, y: p.yPct * height }));
      const left = Math.min(...points.map((p) => p.x)),
        right = Math.max(...points.map((p) => p.x)),
        top = Math.min(...points.map((p) => p.y)),
        bottom = Math.max(...points.map((p) => p.y));
      const line = calloutSegments(
        draft.box,
        draft.leader,
        width,
        height,
      )[1]?.map((p) => ({ x: p.xPct * width, y: p.yPct * height }));
      const avoid = line
        ? [
            { a: line[0]!, b: line[1]! },
            { a: line[1]!, b: line[2]! },
          ]
        : [];
      const next = placeBesideMark({
        mark: { left, right, top, bottom },
        width: controlSize.width,
        height: controlSize.height,
        gap: 4 * scale,
        area,
        avoid,
        avoidClearance: 4 * scale,
        keepSide: side.current,
      });
      side.current = next.side;
      setPlacement((prev) =>
        prev?.host === host &&
        Math.abs(prev.left - next.left) < 0.1 &&
        Math.abs(prev.top - next.top) < 0.1 &&
        prev.side === next.side
          ? prev
          : { host, left: next.left, top: next.top, side: next.side },
      );
    };
    measure();
    let frame = 0;
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          measure();
        });
    };
    const observer = new MutationObserver(schedule),
      layer = host.closest("[data-viewer-zoom-layer]");
    if (layer)
      observer.observe(layer, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, [inputRef, draft, width, height, fontSize, scale]);
  if (!placement || draft.placing) return null;
  const view = pageViewFromElement(placement.host),
    controlSize = pageViewSize(96 * scale, 44 * scale, view),
    matrix = pageViewMatrix(1, 1, view),
    det = matrix[0] * matrix[3] - matrix[1] * matrix[2],
    inverse = [
      matrix[3] / det,
      -matrix[1] / det,
      -matrix[2] / det,
      matrix[0] / det,
      0,
      0,
    ];
  const tapStyle = {
    width: 44 * scale,
    height: 44 * scale,
    padding: 0,
    border: 0,
    background: "transparent",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  } as const;
  const disc = (background: string, borderColor: string) => ({
    width: 20 * scale,
    height: 20 * scale,
    borderRadius: "50%",
    background,
    border: `${scale}px solid ${borderColor}`,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 1px 3px rgba(15,23,42,.28)",
  });
  return createPortal(
    <div
      data-text-edit-actions=""
      data-rich-text-toolbar=""
      data-pan-interactive="true"
      data-action-side={placement.side}
      style={{
        position: "absolute",
        left: placement.left,
        top: placement.top,
        width: controlSize.width,
        height: controlSize.height,
        pointerEvents: "auto",
        zIndex: 59,
      }}
      onPointerDownCapture={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 96 * scale,
          height: 44 * scale,
          display: "flex",
          gap: 8 * scale,
          transform: `translate(-50%, -50%) matrix(${inverse.join(",")})`,
          transformOrigin: "center",
        }}
      >
        <button
          type="button"
          title="Discard changes"
          aria-label="Discard changes"
          style={tapStyle}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }}
        >
          <span style={disc("#fff", "#cbd5e1")}>
            <SurveyIcon name="close" size={10 * scale} color="#475569" />
          </span>
        </button>
        <button
          type="button"
          title="Keep text"
          aria-label="Keep text"
          style={tapStyle}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onCommit();
          }}
        >
          <span style={disc("#2563eb", "#1d4ed8")}>
            <SurveyIcon name="check" size={10 * scale} color="#fff" />
          </span>
        </button>
      </div>
    </div>,
    placement.host,
  );
}
