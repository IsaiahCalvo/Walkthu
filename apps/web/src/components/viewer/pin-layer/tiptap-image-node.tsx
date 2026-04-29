"use client";

// ============================================================================
// Phase 03.5-04 (D-14, D-15) — Block-level resizable image node.
//
// Sizing model — STRICT single source of truth:
//
//   `widthPct` is the ONLY attribute that controls render. The image render
//   emits `style="width: ${widthPct}%"` exclusively — there is NO fallback to
//   `attrs.width` in the rendered style.
//
//   Native corner-handle drag (provided by TipTap 3.x's ResizableNodeView via
//   `Image.configure({ resize: { enabled: true, ... } })`) commits a pixel
//   width to `attrs.width`. A `useEffect` in our React NodeView watches for
//   that, derives `widthPct = clamp(round(width / containerWidth * 100), 5, 100)`,
//   and writes BOTH `widthPct: <derived>` AND `width: null` in a single
//   `updateAttributes` call so the two attributes never carry conflicting
//   values.
//
//   The numeric input writes `widthPct` directly (also clearing `attrs.width`).
//
//   `parseHTML` reads `data-width-pct` first; if absent, derives from inline
//   `style="width: NN%"`. Pure-pixel legacy nodes (`<img width="240">`) parse
//   with `widthPct: null` and render at natural size (acceptable per plan
//   Open Issues #3 — no Phase-03.5 ship path produces such nodes).
//
// Diagnostic seams (`[image-resize:*]`) per D-19 / Plan 04 spec; Plan 10
// strips them at phase close.
// ============================================================================

import Image from "@tiptap/extension-image";
import {
  ReactNodeViewRenderer,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import { useEffect, useRef, useState } from "react";

function clampWidthPct(v: number): number {
  return Math.max(5, Math.min(100, v));
}

/**
 * Derive widthPct from a committed pixel width and the wrapper's parent
 * container width. Exported for the unit test (Test 4) so the math can be
 * exercised without spinning up the full ResizableNodeView pipeline.
 */
export function derivePctFromPx(committedPx: number, containerWidthPx: number): number {
  const safeContainer = containerWidthPx > 0 ? containerWidthPx : 1;
  return clampWidthPct(Math.round((committedPx / safeContainer) * 100));
}

function ImageWithWidthInputView({
  node,
  updateAttributes,
  selected,
}: NodeViewProps) {
  const widthPct = (node.attrs.widthPct as number | null) ?? null;
  const width = (node.attrs.width as number | null) ?? null;
  const [editing, setEditing] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // ── Drag-derive effect (Plan 04 Task 2 step 2 path b) ───────────────────
  // ResizableNodeView's onCommit writes `attrs.width` (pixel value). When we
  // see a non-null width, derive widthPct from (width / containerWidth * 100),
  // clamp 5–100, and clear width — all in a single updateAttributes call so
  // the strict-sync invariant (widthPct is the only render input) holds.
  //
  // The guard `if (width == null) return` prevents an infinite loop: after we
  // write `width: null`, the effect re-runs but exits immediately.
  useEffect(() => {
    if (width == null) return;
    const containerEl = wrapperRef.current?.parentElement;
    const containerWidth = containerEl?.getBoundingClientRect().width ?? 1;
    const derived = derivePctFromPx(width, containerWidth);
    updateAttributes({ widthPct: derived, width: null });
    if (typeof window !== "undefined") {
      console.log("[image-resize:drag-derive]", {
        committedPx: width,
        containerWidth,
        widthPct: derived,
      });
    }
  }, [width, updateAttributes]);

  // ── Selected log seam (Plan 04 Task 2 step 3) ───────────────────────────
  const selectedLoggedRef = useRef(false);
  useEffect(() => {
    if (!selected) {
      selectedLoggedRef.current = false;
      return;
    }
    if (selectedLoggedRef.current) return;
    selectedLoggedRef.current = true;
    if (typeof window !== "undefined") {
      const src = (node.attrs.src as string | undefined) ?? "";
      console.log("[image-resize:selected]", { srcPrefix: src.slice(0, 80) });
    }
  }, [selected, node.attrs.src]);

  function commitInput(rawValue: string) {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) {
      setEditing(false);
      return;
    }
    const clamped = clampWidthPct(parsed);
    updateAttributes({ widthPct: clamped, width: null });
    setEditing(false);
    if (typeof window !== "undefined") {
      console.log("[image-resize:width-pct-set]", { widthPct: clamped });
    }
  }

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      data-type="block-image"
      data-selected={selected ? "true" : "false"}
    >
      {/* eslint-disable-next-line @next/next/no-img-element --
          TipTap NodeViews mount inside ProseMirror, which doesn't compose with
          next/image's required width/height + loader contract. The image src
          is a dynamic signed Supabase URL set per insert, so Next's image
          optimization cannot pre-process it. <img> is the correct choice
          here — same as the rest of the editor's media surfaces. */}
      <img
        src={(node.attrs.src as string | undefined) ?? ""}
        alt={(node.attrs.alt as string | undefined) ?? ""}
        // STRICT: only widthPct drives style. Never fall back to attrs.width.
        style={widthPct != null ? { width: `${widthPct}%` } : undefined}
        draggable={false}
      />
      {selected && (
        <div className="image-width-input">
          {editing ? (
            <input
              type="number"
              min={5}
              max={100}
              defaultValue={widthPct ?? 100}
              onBlur={(e) => commitInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  commitInput((e.target as HTMLInputElement).value);
                } else if (e.key === "Escape") {
                  setEditing(false);
                }
              }}
              autoFocus
              aria-label="Image width percent"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label="Edit image width percent"
            >
              {widthPct ?? 100}%
            </button>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

/**
 * ResizableImage = Image + widthPct attribute + React NodeView.
 *
 * The base Image extension supplies `setImage` command and core attrs (src,
 * alt, title). We override `width` so it parses to null and never renders to
 * the inline style — widthPct is the strict single source of truth.
 */
export const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      widthPct: {
        default: null as number | null,
        parseHTML: (el: HTMLElement) => {
          const direct = el.getAttribute("data-width-pct");
          if (direct) {
            const n = Number(direct);
            return Number.isFinite(n) ? Math.round(n) : null;
          }
          const styleAttr = el.getAttribute("style") ?? "";
          const m = styleAttr.match(/width:\s*(\d+(?:\.\d+)?)%/);
          return m ? Math.round(Number(m[1])) : null;
        },
        renderHTML: (attrs: { widthPct?: number | null }) =>
          attrs.widthPct != null
            ? {
                "data-width-pct": String(attrs.widthPct),
                style: `width: ${attrs.widthPct}%`,
              }
            : {},
      },
      // Override parent's `width` so attrs.width is NEVER written to the
      // rendered style — widthPct is the only sizing input. We still let the
      // attribute exist on the node (so ResizableNodeView's onCommit can write
      // a pixel value to it transiently); the drag-derive effect immediately
      // clears it.
      width: {
        default: null as number | null,
        parseHTML: () => null,
        renderHTML: () => ({}),
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageWithWidthInputView);
  },
});
