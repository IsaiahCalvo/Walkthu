"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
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
  requestPropertiesApply,
  setPropertiesPanelOpen,
  usePropertiesPanelOpen,
} from "./properties-panel-store";
import "./properties-panel.css";

// Properties panel (Nightly, flag "properties-panel"), after Survey's
// SelectionPropertiesPanel: a 260px card on the right of the viewer. Portaled
// to document.body so page zoom cannot shrink it. Opens when a mark is picked
// and stays open across picks until closed.

const FIELDS: ReadonlyArray<{ field: keyof TransformRead; label: string; title: string }> = [
  { field: "x", label: "X", title: "Left edge, points from the page's left" },
  { field: "y", label: "Y", title: "Top edge, points from the page's top" },
  { field: "w", label: "W", title: "Width in points" },
  { field: "h", label: "H", title: "Height in points" },
];

function selectionKey(ids: ReadonlySet<string>): string {
  return [...ids].sort().join(",");
}

export function PropertiesPanel({ walkthroughId }: { walkthroughId: string }) {
  const open = usePropertiesPanelOpen();
  const snapshot = useMarkupsSnapshot(walkthroughId);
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
  const pickKey = selectionKey(snapshot.selectedIds);
  const [frame, setFrame] = useState<{ top: number; right: number; bottom: number } | null>(null);

  useEffect(() => {
    if (snapshot.selectedIds.size === 0) return;
    setPropertiesPanelOpen(true);
  }, [pickKey, snapshot.selectedIds.size]);

  const active = open && picked.length > 0;

  useLayoutEffect(() => {
    if (!active) return undefined;
    const place = () => {
      const viewer = document.querySelector<HTMLElement>("[data-testid='walkthrough-viewer']");
      const box = viewer?.getBoundingClientRect();
      if (!box || box.width < 8) {
        setFrame({ top: 88, right: 16, bottom: 16 });
        return;
      }
      setFrame({
        top: box.top + 10,
        right: Math.max(10, window.innerWidth - box.right + 10),
        bottom: Math.max(10, window.innerHeight - box.bottom + 10),
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [active]);

  if (!active || typeof document === "undefined") return null;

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

  return createPortal(
    <aside
      role="complementary"
      aria-label="Properties"
      data-testid="properties-panel"
      className="props-panel"
      style={{
        top: frame?.top ?? 88,
        right: frame?.right ?? 16,
        bottom: frame?.bottom ?? 16,
        width: 260,
      }}
    >
      <header className="props-panel__header">
        <div className="props-panel__heading">
          <div className="props-panel__count">{headerCountText(picked.length)}</div>
          <div className="props-panel__kind">{selectionKindLabel(picked)}</div>
        </div>
        <button
          type="button"
          aria-label="Close properties"
          title="Close properties"
          onClick={() => setPropertiesPanelOpen(false)}
          className="props-panel__icon-button"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <section aria-label="Transform" className="props-panel__body">
        <div className="props-panel__section-head">Transform</div>
        <div className="props-panel__section-body">
          {!samePage ? (
            <p className="props-panel__muted">Pick marks on one page to move or size them here.</p>
          ) : allLocked ? (
            <p className="props-panel__muted">Locked marks can&apos;t be moved or sized.</p>
          ) : !read ? (
            <p className="props-panel__muted">Scroll to the page to see its sizes.</p>
          ) : (
            <div className="props-panel__grid">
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
        </div>
      </section>
    </aside>,
    document.body,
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
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      skipBlurRef.current = true;
      setText(formatPt(value));
      event.currentTarget.blur();
    } else if (!once && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const base = parseTyped(text) ?? value;
      const next = base + (event.key === "ArrowUp" ? 1 : -1);
      setText(formatPt(next));
      onCommit(next);
    }
  };
  return (
    <label className="flex h-8 items-center gap-1.5 rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2" title={title}>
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
        className="min-w-0 flex-1 bg-transparent text-right text-[var(--text-primary)] outline-none disabled:opacity-50"
      />
      {suffix ? <span className="text-[var(--text-muted)]">{suffix}</span> : null}
    </label>
  );
}
