"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { useMarkupsSnapshot } from "../markups/markups-store";
import { annotationPageKey } from "../stroke-layer/stroke-layer-model";
import {
  changeableMarks,
  formatPt,
  headerCountText,
  onePage,
  parseTyped,
  planTypedChange,
  readTransform,
  selectionKindLabel,
  type TransformField,
  type TransformRead,
} from "./properties-panel-model";
import {
  propertiesPanelFits,
  requestPropertiesApply,
  setPropertiesPanelOpen,
  usePropertiesPanelOpen,
} from "./properties-panel-store";

// Properties panel (Nightly, flag "properties-panel"), after Survey's
// SelectionPropertiesPanel: a card on the right of the viewer for the picked
// marks, opened from the mark menu and kept open across picks until closed.
// It holds the Transform boxes (X Y W H in page points, and Turn); colour,
// width and fill stay in the tool bar's style row, as now. Every change is
// the stroke layer's own save, so it syncs and undoes like a drag.
// On a narrow screen the same fields open in a bottom sheet.

const FIELDS: ReadonlyArray<{ field: keyof TransformRead; label: string; title: string }> = [
  { field: "x", label: "X", title: "Left edge, points from the page's left" },
  { field: "y", label: "Y", title: "Top edge, points from the page's top" },
  { field: "w", label: "W", title: "Width in points" },
  { field: "h", label: "H", title: "Height in points" },
];

export function PropertiesPanel({ walkthroughId }: { walkthroughId: string }) {
  const open = usePropertiesPanelOpen();
  const snapshot = useMarkupsSnapshot(walkthroughId);
  // StrokeLayer mounts inside the CSS-transformed zoom layer; portal into this
  // viewer tab's own untransformed [data-popup-portal] container (never another
  // hidden tab's portal) so the panel stays full-size (260px) and visible at any
  // canvas zoom (#439).
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const setAnchorRef = useCallback((node: HTMLSpanElement | null) => {
    if (!node) return;
    const ownPortal = node.closest<HTMLElement>("[data-popup-portal]");
    const next = ownPortal ?? document.querySelector<HTMLElement>("[data-popup-portal]");
    setPortalTarget((current) => (current === next ? current : next));
  }, []);

  const picked = useMemo(() => {
    if (snapshot.selectedIds.size === 0) return [];
    const out: AnnotationRecord[] = [];
    for (const list of Object.values(snapshot.annotationsByPage)) {
      for (const annotation of list) {
        if (snapshot.selectedIds.has(annotation.id)) out.push(annotation);
      }
    }
    return out;
  }, [snapshot.annotationsByPage, snapshot.selectedIds]);

  const visible = open && picked.length > 0;
  useEffect(() => {
    if (!visible) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || propertiesPanelFits()) return;
      if (event.target instanceof Element && event.target.closest('dialog, [role="dialog"], [role="menu"], [role="listbox"]')) {
        return;
      }
      event.preventDefault();
      setPropertiesPanelOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [visible]);

  if (!visible) return null;

  const samePage = onePage(picked);
  const page = samePage ? snapshot.pageSizes.get(annotationPageKey(picked[0]!)) : undefined;
  const marks = changeableMarks(picked);
  const read = samePage ? readTransform(marks, page) : null;
  const allLocked = marks.length === 0;
  const hasText = marks.some((annotation) => annotation.stroke.text);

  const apply = (field: TransformField, value: number) => {
    const changes = planTypedChange(picked, page, field, value);
    if (changes.length > 0) requestPropertiesApply({ walkthroughId, changes });
  };

  const panel = (
    <aside
      role="complementary"
      aria-label="Properties"
      data-testid="properties-panel"
      // Beside the right rail: it takes its new place at once when the rail
      // opens or closes and slides over on the panel time (lib/panel-glide.ts).
      data-panel-glide="move"
      className="fixed inset-x-0 bottom-0 z-[85] max-h-[65dvh] overflow-y-auto rounded-t-lg border border-[var(--border-2)] bg-[var(--bg-elev-2)] pb-[env(safe-area-inset-bottom)] text-xs text-[var(--text-secondary)] shadow-[var(--shadow-float)] md:left-auto md:bottom-auto md:top-28 md:w-[260px] md:rounded-md md:pb-0 md:right-[calc(var(--notes-rail-width,48px)+16px)]"
    >
      <header className="flex items-start justify-between gap-2 border-b border-[var(--border-2)] px-3 py-2">
        <div>
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            {headerCountText(picked.length)}
          </div>
          <div className="text-[var(--text-muted)]">{selectionKindLabel(picked)}</div>
        </div>
        <button
          type="button"
          aria-label="Close properties"
          title="Close properties"
          onClick={() => setPropertiesPanelOpen(false)}
          className="grid size-9 shrink-0 place-items-center md:size-6 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <section aria-label="Transform" className="px-3 py-2">
        <div className="mb-1.5 font-medium text-[var(--text-primary)]">Transform</div>
        {!samePage ? (
          <p className="text-[var(--text-muted)]">Pick marks on one page to move or size them here.</p>
        ) : allLocked ? (
          <p className="text-[var(--text-muted)]">Locked marks can&apos;t be moved or sized.</p>
        ) : !read ? (
          <p className="text-[var(--text-muted)]">Scroll to the page to see its sizes.</p>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {FIELDS.map(({ field, label, title }) => (
              <NumberBox
                key={`${field}:${formatPt(read[field])}`}
                label={label}
                title={title}
                value={read[field]}
                onCommit={(value) => apply(field, value)}
              />
            ))}
            <NumberBox
              key="turn"
              label="Turn"
              title={hasText ? "Text boxes stay level" : "Turn by degrees, clockwise"}
              value={0}
              disabled={hasText}
              suffix="°"
              once
              onCommit={(value) => apply("turn", value)}
            />
          </div>
        )}
      </section>
    </aside>
  );

  return (
    <>
      <span ref={setAnchorRef} hidden />
      {portalTarget ? createPortal(panel, portalTarget) : panel}
    </>
  );
}

function NumberBox({
  label,
  title,
  value,
  disabled,
  suffix,
  once,
  onCommit,
}: {
  label: string;
  title: string;
  value: number;
  disabled?: boolean;
  suffix?: string;
  /** Acts once per typed value and never steps (Turn). */
  once?: boolean;
  onCommit: (value: number) => void;
}) {
  const [text, setText] = useState(() => formatPt(value));
  const skipBlurRef = useRef(false);
  const commit = (raw: string) => {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }
    const typed = parseTyped(raw);
    // A one-off box (Turn) goes back to its reading after it acts.
    if (typed === null || once) setText(formatPt(value));
    if (typed !== null) onCommit(typed);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      // Leaving the box commits it (once).
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      skipBlurRef.current = true;
      setText(formatPt(value));
      event.currentTarget.blur();
    } else if (!once && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      // Up / Down step 1 and apply at once.
      event.preventDefault();
      const base = parseTyped(text) ?? value;
      const next = base + (event.key === "ArrowUp" ? 1 : -1);
      setText(formatPt(next));
      onCommit(next);
    }
  };
  return (
    <label className="flex h-8 items-center gap-1.5 rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 focus-within:ring-2 focus-within:ring-[var(--focus)] pointer-coarse:min-h-11" title={title}>
      <span className="w-7 shrink-0 text-[var(--text-muted)]">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        disabled={disabled}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => commit(text)}
        onKeyDown={onKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent text-right text-[var(--text-primary)] outline-none disabled:opacity-50"
      />
      {suffix ? <span className="text-[var(--text-muted)]">{suffix}</span> : null}
    </label>
  );
}
