"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePanelsOverlay, usePhoneLayout } from "@/lib/phone-layout";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { PhoneSheet } from "@/components/phone-sheet";
import { PanelRightIcon } from "@/components/ui/action-icons";
import Icon from "@/vendor/survey-viewer/src/Icons";
import "@/vendor/survey-viewer/src/components/SelectionPropertiesPanel.css";
import { beginPanelGlide, glidePanelChange, type PanelGlide } from "@/lib/panel-glide";
import { MOTION_MS } from "@/lib/motion";
import { leavingProps, useExitPresence } from "../use-exit-presence";
import { BeforeCommit } from "../before-commit";
import { viewerScopeFor } from "../viewer-scope";
import { useMarkupsSnapshot } from "../markups/markups-store";
import { useAuthorNames } from "../comments/comments-store";
import { groupStyle } from "../selection/group-style";
import { holdPickedPdfMarks, unionPickBox, usePickedPdfMarks } from "../selection/pick-move";
import { annotationPageKey } from "../stroke-layer/stroke-layer-model";
import { ownMarkFacts } from "./own-mark-facts";
import {
  authorLabel,
  changeableMarks,
  formatMarkDate,
  formatPt,
  headerCountText,
  joinTransform,
  onePage,
  parseTyped,
  planTypedChange,
  readTransform,
  selectionKindLabel,
  typedTransform,
  type TransformField,
  type TransformRead,
} from "./properties-panel-model";
import {
  requestPropertiesApply,
  setPropertiesPanelOpen,
  setPropertiesPanelPinned,
  usePropertiesPanelOpen,
  usePropertiesPanelPinned,
} from "./properties-panel-store";
import { PropertiesPanelSections } from "./properties-panel-sections";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import { useSidePanelRoom } from "../side-panel-room";

// Properties panel (Nightly, flag "properties-panel"), after Survey's
// SelectionPropertiesPanel: a card on the right of the viewer for the picked
// marks. On a desk a pick opens it; "Collapse menu" shuts it until "Expand
// menu" (the selection quick bar) opens it again; "Pin to side panel" docks
// it as a 260px full-height column beside the right rail, the drawing
// gliding aside for it, and pinned it stays with nothing picked. The card
// slides 8px in from the right as it fades in on the panel time and leaves
// in 150ms on the ease-in curve (Survey SelectionPropertiesPanel.css).
// Its sections (properties-panel-sections.tsx) are Survey's: Subject, Note,
// Transform, Selected colors, Stroke, Border styles, Fill and Text. Every
// change is the mark layer's own save, so it syncs and undoes like a drag.
// On a phone (lib/phone-layout.ts) the Transform boxes and Turn open in the
// phone's bottom sheet (../phone-sheet.tsx): a grab handle, drag or flick down
// to close, a backdrop, focus kept inside, and the back gesture closes it.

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

  // The PDF's own marks have the same boxes (Survey).
  const pdf = usePickedPdfMarks(walkthroughId);
  const count = picked.length + pdf.count;

  const phone = usePhoneLayout();
  const pinned = usePropertiesPanelPinned() && !phone;
  const visible = open && count > 0;
  // A pinned dock stays with nothing picked; the floating card goes.
  // In a window too narrow to give it room it lies over the drawing instead,
  // so there it goes too.
  const overlay = usePanelsOverlay();
  const deskShown = !phone && open && ((pinned && !overlay) || count > 0);
  const [deskMounted, deskLeaving] = useExitPresence(deskShown, MOTION_MS.panelExit);
  // The phone sheet slides out after its marks are gone: it keeps showing
  // what it last showed while it leaves.
  const lastBody = useRef<{ title: string; subtitle: string; body: ReactNode } | null>(null);
  const close = useCallback(() => setPropertiesPanelOpen(false), []);
  const deskRef = useRef<HTMLElement | null>(null);
  // A press on the page picks another mark before the box it leaves can save.
  // So the box is left first: what was typed goes to the mark it was typed for.
  useEffect(() => {
    if (!deskMounted) return;
    const leaveBox = (event: PointerEvent) => {
      const box = document.activeElement;
      const panel = deskRef.current;
      if (box instanceof HTMLElement && panel?.contains(box) && !panel.contains(event.target as Node)) box.blur();
    };
    window.addEventListener("pointerdown", leaveBox, true);
    return () => window.removeEventListener("pointerdown", leaveBox, true);
  }, [deskMounted]);

  // Pinned, the drawing makes room beside the rail and glides over to it
  // (lib/panel-glide.ts), as it does for the Node side panel.
  const docked = pinned && deskShown && !overlay;
  // The person pinned it, so it stays and the others make room.
  useSidePanelRoom(walkthroughId, docked, 260, null);
  const glideRef = useRef<PanelGlide | null>(null);
  const measureBefore = () => {
    glideRef.current = portalTarget ? beginPanelGlide(viewerScopeFor(portalTarget)) : null;
  };
  useLayoutEffect(() => {
    const measured = glideRef.current;
    glideRef.current = null;
    const scope = viewerScopeFor(portalTarget);
    if (!scope || !portalTarget) return;
    const width = docked ? "260px" : "";
    if (scope.style.getPropertyValue("--properties-dock-width") === width) return;
    glidePanelChange(scope, () => {
      if (width) scope.style.setProperty("--properties-dock-width", width);
      else scope.style.removeProperty("--properties-dock-width");
    }, measured);
  }, [docked, portalTarget]);

  const pdfPage = pdf.panel?.pageKey;
  const pageKey = picked[0] ? annotationPageKey(picked[0]) : pdfPage;
  const samePage = onePage(picked) && (!pdfPage || pageKey === pdfPage);
  const page = samePage && pageKey ? snapshot.pageSizes.get(pageKey) : undefined;
  const facts = useMemo(() => {
    const own = picked.map((annotation) => ownMarkFacts(annotation, page));
    return own.every((mark) => mark !== null) ? [...own, ...(pdf.panel?.marks ?? [])] : null;
  }, [page, pdf.panel, picked]);
  const kind = selectionKindLabel(picked, pdf.panel?.marks.map((mark) => mark.kind));
  // Who made the one picked mark: a PDF names its own, yours have an account.
  const lone = count === 1 ? facts?.[0] : undefined;
  const makerId = lone && picked.length === 1 ? lone.author : null;
  const { people, userId } = useAuthorNames(
    walkthroughId, deskShown && Boolean(makerId) && makerId !== OWN_AUTHOR, makerId ? [makerId] : [],
  );
  const maker = picked.length === 1 ? authorLabel(makerId, userId, people) : lone?.author || "Unknown";
  const about = lone ? [maker, formatMarkDate(lone.created)].filter(Boolean).join(" · ") : null;
  const group = useMemo(() => {
    const locked = facts?.every((mark) => mark.locked);
    // A locked pick still shows its paint, turned off.
    const marks = locked ? picked.map((mark) => ({ ...mark, stroke: { ...mark.stroke, locked: undefined } })) : picked;
    const paint = locked ? pdf.paint.map((mark) => ({ ...mark, locked: false })) : pdf.paint;
    return paint.length < pdf.count ? null : groupStyle(marks, paint);
  }, [facts, pdf.count, pdf.paint, picked]);

  let current: { title: string; subtitle: string; body: ReactNode } | null = null;
  if (visible && !phone) {
    current = {
      title: headerCountText(count),
      subtitle: kind,
      body: facts && page ? (
        <PropertiesPanelSections
          walkthroughId={walkthroughId}
          picked={picked}
          hasPdfMarks={pdf.count > 0}
          marks={facts}
          group={group}
          page={page}
          kind={kind}
        />
      ) : (
        <div className="props-panel__body props-panel__empty">Scroll to the page to see its settings.</div>
      ),
    };
  } else if (visible) {
    const marks = changeableMarks(picked);
    const pdfBox = unionPickBox((pdf.panel?.marks ?? []).filter((mark) => mark.movable).map((mark) => mark.box));
    const pdfRead = pdfBox && page ? {
      x: pdfBox.left * page.width,
      y: pdfBox.top * page.height,
      w: (pdfBox.right - pdfBox.left) * page.width,
      h: (pdfBox.bottom - pdfBox.top) * page.height,
    } : null;
    const read = samePage ? joinTransform(readTransform(marks, page), pdfRead) : null;
    const allLocked = marks.length === 0 && !pdfBox;
    const hasText = marks.some((annotation) => annotation.stroke.text);

    const apply = (field: TransformField, value: number) => {
      const change = read && typedTransform(read, field, value);
      if (!change || !page) return;
      const groupId = pdfBox ? crypto.randomUUID() : undefined;
      const changes = planTypedChange(picked, page, field, value, read);
      if (changes.length > 0) requestPropertiesApply({ walkthroughId, changes, groupId });
      const mover = groupId ? holdPickedPdfMarks(walkthroughId) : null;
      if (!mover || !groupId) return;
      if (change.kind === "move") mover.drop(change.dx / page.width, change.dy / page.height, groupId);
      else mover.dropFrame?.(change, { w: page.width, h: page.height }, groupId);
    };

    current = {
      title: headerCountText(count),
      subtitle: kind,
      body: (
        <section aria-label="Transform">
          <div className="mb-1.5 font-medium text-[var(--text-primary)] phone:mb-2 phone:text-[12px] phone:leading-4 phone:text-[var(--text-muted)]">Transform</div>
          {!samePage ? (
            <p className="text-[var(--text-muted)]">Pick marks on one page to move or size them here.</p>
          ) : allLocked ? (
            <p className="text-[var(--text-muted)]">Locked marks can&apos;t be moved or sized.</p>
          ) : !read ? (
            <p className="text-[var(--text-muted)]">Scroll to the page to see its sizes.</p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 phone:gap-2">
              {FIELDS.map(({ field, label, title }) => (
                <NumberBox
                  key={`${field}:${formatPt(read[field])}`}
                  label={label}
                  title={title}
                  value={read[field]}
                  suffix="pt"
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
      ),
    };
  }
  if (current) lastBody.current = current;

  let panel: ReactNode = null;
  if (phone) {
    const shown = current ?? lastBody.current;
    panel = shown ? (
      <PhoneSheet
        open={visible}
        onClose={close}
        label="Properties"
        title={shown.title}
        subtitle={shown.subtitle}
        testId="properties-panel"
      >
        {shown.body}
      </PhoneSheet>
    ) : null;
  } else if (deskMounted) {
    const shown = current ?? (deskLeaving ? lastBody.current : null);
    panel = (
      <aside
        ref={deskRef}
        role="complementary"
        aria-label="Properties"
        data-testid="properties-panel"
        data-docked={pinned ? "" : undefined}
        // Beside the right rail: it takes its new place at once when the rail
        // opens or closes and slides over on the panel time (lib/panel-glide.ts).
        data-panel-glide="move"
        {...leavingProps(deskLeaving)}
        className={`properties-panel z-[85] flex flex-col overflow-hidden border border-[var(--border)] bg-[var(--panel-bg)] text-[13px] leading-[normal] text-[var(--text-1)] ${
          pinned
            ? "absolute inset-y-0 right-[calc(var(--notes-rail-width,48px)+var(--pin-sidebar-width,0px))] w-[260px] rounded-none border-y-0 border-r-0"
            : // 10px in from the plan's edges, under the tool's options row (Survey).
              "absolute bottom-[10px] right-[calc(var(--notes-rail-width,48px)+10px)] top-[calc(var(--chrome-bar-h)+10px)] w-[260px] rounded-[10px] shadow-[var(--shadow-popover)]"
        }`}
      >
        <header className="props-panel__header">
          <div className="props-panel__heading">
            {/* Survey's (Drawboard's): with nothing picked it is titled "Select". */}
            <div className="props-panel__count">{shown ? shown.title : "Select"}</div>
            {shown ? <div className="props-panel__kind">{shown.subtitle}</div> : null}
            {shown && about ? <div className="props-panel__meta">{about}</div> : null}
          </div>
          {/* As Survey's: Collapse menu (the panel glyph, never Expand
              menu's), shown only while it floats, then the pin. */}
          {pinned ? null : (
            <button
              type="button"
              className="props-panel__icon-button"
              aria-label="Collapse menu"
              data-tip="Collapse menu"
              data-tip-side="below"
              onClick={close}
            >
              <PanelRightIcon className="size-4" />
            </button>
          )}
          <button
            type="button"
            className="props-panel__icon-button aria-pressed:text-[var(--accent)]"
            aria-label={pinned ? "Unpin side panel" : "Pin to side panel"}
            aria-pressed={pinned}
            data-tip={pinned ? "Unpin side panel" : "Pin to side panel"}
            data-tip-side="below"
            onClick={() => setPropertiesPanelPinned(!pinned)}
          >
            <Icon name="pushPin" size={16} className={undefined} style={undefined} />
          </button>
        </header>
        {shown ? shown.body : <div className="props-panel__body props-panel__empty">Pick a mark to see its settings here.</div>}
      </aside>
    );
  }

  return (
    <>
      <BeforeCommit change={docked} read={measureBefore} />
      <span ref={setAnchorRef} hidden />
      {panel && portalTarget ? createPortal(panel, portalTarget) : panel}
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
    <label className="flex h-8 items-center gap-1.5 rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 focus-within:ring-2 focus-within:ring-[var(--focus)] pointer-coarse:min-h-11 phone:h-11 phone:bg-[var(--bg-elev-2)] phone:px-3" data-tip={title} data-tip-side="below">
      <span className="w-7 shrink-0 text-[var(--text-muted)] phone:w-9 phone:text-[14px]">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        disabled={disabled}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => commit(text)}
        onKeyDown={onKeyDown}
        // 16px on a phone, so iOS never zooms the page when the box takes focus.
        className="h-full min-w-0 flex-1 bg-transparent text-right text-[var(--text-primary)] outline-none disabled:opacity-50 phone:text-base"
      />
      {suffix ? <span className="text-[var(--text-muted)]">{suffix}</span> : null}
    </label>
  );
}
