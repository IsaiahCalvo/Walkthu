"use client";

// Node Dock — floating bottom-center picker shown when the Node tool is active
// (toolbar click or `N` hotkey). Lets the user pick the "Default" node OR any
// category from the active template's node types.
//
// Layout, left → right:
//   [ Default tile ]  [ Template selector ]  [ category tiles… ]  [ +N more chip ]
//
// Per design notes:
// - Every tile shows its label underneath the glyph (no inline labels, no kbd badge).
// - Active tile gets a thin accent underline.
// - Hover gets a subtle background/border tint — no vertical-lift transform.
// - Template selector and "+N more" chip are always visible, never hidden.
// - Template selector is a custom drop-up menu that matches the app's dark
//   chrome (the native <select> rendered with one item visible at a time and
//   didn't fit the rest of the UI).
// - Glyphs are optional. A node renders its `iconSignedUrl` if set; otherwise
//   it's just a colored ring around the fill. The dock mirrors that — no
//   fabricated first-letter.
//
// Diagnostic seam: `[node-dock]` — fires on tile selection, template change,
// dropdown open/close, and the (currently no-op) "+N more" click.

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

const DEFAULT_RING = "var(--accent)";
const DEFAULT_FILL = "#ffffff";
const DEFAULT_VISIBLE_TILE_LIMIT = 6;
const LONG_PRESS_MS = 550;

type Props = {
  templates: TemplateRecord[];
  fallbackNodeTypes: NodeTypeRecord[];
  selectedTemplateId: string | null;
  selectedNodeTypeId: string | null;
  onTemplateChange: (templateId: string | null) => void;
  onNodeTypeChange: (nodeTypeId: string | null) => void;
  visibleTileLimit?: number;
};

export function NodeDock({
  templates,
  fallbackNodeTypes,
  selectedTemplateId,
  selectedNodeTypeId,
  onTemplateChange,
  onNodeTypeChange,
  visibleTileLimit = DEFAULT_VISIBLE_TILE_LIMIT,
}: Props) {
  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null;
  const baseCategoryNodeTypes: NodeTypeRecord[] = activeTemplate?.nodeTypes ?? fallbackNodeTypes;
  const orderKey = `walkthrough.nodeDock.order.${activeTemplate?.id ?? "fallback"}`;
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragSuppressed, setDragSuppressed] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const activeCategoryIds = useMemo(
    () => baseCategoryNodeTypes.map((nodeType) => nodeType.id),
    [baseCategoryNodeTypes],
  );
  const categoryNodeTypes = useMemo(() => {
    const byId = new Map(baseCategoryNodeTypes.map((nodeType) => [nodeType.id, nodeType]));
    const ordered = orderedIds
      .map((id) => byId.get(id))
      .filter((nodeType): nodeType is NodeTypeRecord => Boolean(nodeType));
    const remaining = baseCategoryNodeTypes.filter((nodeType) => !orderedIds.includes(nodeType.id));
    return [...ordered, ...remaining];
  }, [baseCategoryNodeTypes, orderedIds]);
  const clampedVisibleLimit = Math.min(10, Math.max(5, Math.round(visibleTileLimit)));
  const visibleCategories = categoryNodeTypes.slice(0, clampedVisibleLimit);
  const overflowCategories = categoryNodeTypes.slice(clampedVisibleLimit);
  const overflowCount = Math.max(0, categoryNodeTypes.length - visibleCategories.length);
  const overflowColumns = Math.max(1, Math.min(3, overflowCategories.length));
  const overflowWidth = overflowColumns * 76 + 8;
  const [overflowOpen, setOverflowOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);

  const isDefaultActive = selectedNodeTypeId === null;

  function handlePickDefault() {
    console.log("[node-dock] pick default");
    onNodeTypeChange(null);
  }

  function handlePickCategory(nodeType: NodeTypeRecord) {
    if (dragSuppressed) {
      setDragSuppressed(false);
      return;
    }
    console.log("[node-dock] pick category", { id: nodeType.id, name: nodeType.name });
    onNodeTypeChange(nodeType.id);
    setOverflowOpen(false);
  }

  function saveOrder(nextIds: string[]) {
    setOrderedIds(nextIds);
    try {
      window.localStorage.setItem(orderKey, JSON.stringify(nextIds));
    } catch {
      // ignore local preference persistence failures
    }
  }

  function moveDraggedNode(targetId: string) {
    if (!draggingId || draggingId === targetId) return;
    const current = categoryNodeTypes.map((nodeType) => nodeType.id);
    const from = current.indexOf(draggingId);
    const to = current.indexOf(targetId);
    if (from === -1 || to === -1) return;
    const next = current.slice();
    next.splice(from, 1);
    next.splice(to, 0, draggingId);
    saveOrder(next);
  }

  function startLongPress(nodeTypeId: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const target = event.currentTarget;
    dragPointerIdRef.current = event.pointerId;
    longPressTimerRef.current = window.setTimeout(() => {
      setDraggingId(nodeTypeId);
      setDragSuppressed(true);
      target.setPointerCapture(event.pointerId);
    }, LONG_PRESS_MS);
  }

  function clearLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function handleDragMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!draggingId || event.pointerId !== dragPointerIdRef.current) return;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const target = element?.closest<HTMLElement>("[data-node-dock-node-id]");
    const targetId = target?.dataset.nodeDockNodeId;
    if (targetId) moveDraggedNode(targetId);
  }

  function endDrag() {
    clearLongPress();
    setDraggingId(null);
    dragPointerIdRef.current = null;
    window.setTimeout(() => setDragSuppressed(false), 0);
  }

  function handleTemplateChange(nextId: string | null) {
    console.log("[node-dock] template change", {
      from: selectedTemplateId,
      to: nextId,
    });
    onTemplateChange(nextId);
    onNodeTypeChange(null);
    setOverflowOpen(false);
  }

  function handleMoreClick() {
    console.log("[node-dock] more clicked", { overflowCount });
    if (overflowCount > 0) setOverflowOpen((value) => !value);
  }

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(orderKey);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        setOrderedIds(parsed.filter((id): id is string => activeCategoryIds.includes(id)));
      } else {
        setOrderedIds([]);
      }
    } catch {
      setOrderedIds([]);
    }
  }, [orderKey, activeCategoryIds]);

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  useEffect(() => {
    if (!overflowOpen) return;
    function onDocPointer(event: PointerEvent) {
      if (!dockRef.current) return;
      if (!dockRef.current.contains(event.target as Node)) setOverflowOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOverflowOpen(false);
    }
    document.addEventListener("pointerdown", onDocPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [overflowOpen]);

  return (
    <div
      ref={dockRef}
      data-testid="node-dock"
      className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-stretch gap-0.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-0.5 py-0.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
      style={{ maxWidth: "calc(100% - 28px)" }}
    >
      <DockTile
        label="Default"
        ringColor={DEFAULT_RING}
        fillColor={DEFAULT_FILL}
        iconUrl={null}
        active={isDefaultActive}
        onClick={handlePickDefault}
        title="Default node"
      />

      <TemplateDropup
        templates={templates}
        activeTemplateId={activeTemplate?.id ?? null}
        onChange={handleTemplateChange}
      />

      {visibleCategories.map((nodeType) => (
        <DockTile
          key={nodeType.id}
          nodeId={nodeType.id}
          label={nodeType.name}
          // null = explicit transparent; let DockTile decide what to do.
          // We do NOT fall back to default ring/fill here.
          ringColor={nodeType.color}
          fillColor={nodeType.fill_color}
          textColor={nodeType.text_color ?? null}
          iconUrl={nodeType.iconSignedUrl ?? null}
          iconMode={nodeType.icon_mode}
          iconOffsetX={nodeType.icon_offset_x}
          iconOffsetY={nodeType.icon_offset_y}
          iconScale={nodeType.icon_scale}
          glyphText={nodeType.glyph?.trim() || firstLetter(nodeType.name)}
          active={selectedNodeTypeId === nodeType.id}
          onClick={() => handlePickCategory(nodeType)}
          title={nodeType.name}
          dragging={draggingId === nodeType.id}
          onPointerDown={(event) => startLongPress(nodeType.id, event)}
          onPointerMove={handleDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
      ))}

      <div className="relative flex">
        {overflowOpen && overflowCategories.length > 0 ? (
          <div
            role="menu"
            className="absolute bottom-full right-0 z-40 mb-1 grid max-h-[240px] w-[236px] grid-cols-3 gap-0.5 overflow-y-auto rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_10px_24px_rgba(0,0,0,0.55)]"
            style={{
              width: `${overflowWidth}px`,
              gridTemplateColumns: `repeat(${overflowColumns}, minmax(0, 1fr))`,
            }}
          >
            {overflowCategories.map((nodeType) => (
              <DockTile
                key={nodeType.id}
                nodeId={nodeType.id}
                label={nodeType.name}
                ringColor={nodeType.color}
                fillColor={nodeType.fill_color}
                textColor={nodeType.text_color ?? null}
                iconUrl={nodeType.iconSignedUrl ?? null}
                iconMode={nodeType.icon_mode}
                iconOffsetX={nodeType.icon_offset_x}
                iconOffsetY={nodeType.icon_offset_y}
                iconScale={nodeType.icon_scale}
                glyphText={nodeType.glyph?.trim() || firstLetter(nodeType.name)}
                active={selectedNodeTypeId === nodeType.id}
                onClick={() => handlePickCategory(nodeType)}
                title={nodeType.name}
                dragging={draggingId === nodeType.id}
                onPointerDown={(event) => startLongPress(nodeType.id, event)}
                onPointerMove={handleDragMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              />
            ))}
          </div>
        ) : null}
        <button
          type="button"
          onClick={handleMoreClick}
          className="flex min-w-[28px] flex-col items-center justify-center rounded-sm border border-transparent px-1 text-[var(--text-muted)] transition-colors hover:border-[var(--border-2)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
          title={overflowCount > 0 ? `${overflowCount} more categories` : "More categories"}
        >
          <span className="text-[10px] font-semibold leading-none">
            {overflowCount > 0 ? `+${overflowCount}` : "•••"}
          </span>
        </button>
      </div>
    </div>
  );
}

type DockTileProps = {
  label: string;
  nodeId?: string;
  // null/empty = explicit "transparent / no ring or fill". Distinct from
  // a hex value, so the dock can drop the border / drop the substrate.
  ringColor: string | null;
  fillColor: string | null;
  textColor?: string | null;
  iconUrl: string | null;
  iconMode?: "inset" | "fullbleed" | null;
  iconOffsetX?: number | null;
  iconOffsetY?: number | null;
  iconScale?: number | null;
  glyphText?: string;
  active: boolean;
  onClick: () => void;
  title: string;
  dragging?: boolean;
  onPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
};

// YIQ luminance picker — mirrors the helper in templates-panel + pin so
// glyph color contrasts the visible chrome when fill is transparent.
function pickContrastTextColor(bgHex: string): "#000000" | "#ffffff" {
  const m = bgHex.trim().replace("#", "");
  if (m.length !== 6) return "#000000";
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#000000";
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#ffffff";
}

function DockTile({
  label,
  nodeId,
  ringColor,
  fillColor,
  textColor,
  iconUrl,
  iconMode,
  iconOffsetX,
  iconOffsetY,
  iconScale,
  glyphText,
  active,
  onClick,
  title,
  dragging = false,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: DockTileProps) {
  const isFullbleed = iconMode === "fullbleed" && Boolean(iconUrl);
  const offX = iconOffsetX ?? 0;
  const offY = iconOffsetY ?? 0;
  const scale = iconScale ?? 1;
  const iconTransform = `translate(${offX * 50}%, ${offY * 50}%) scale(${scale})`;
  // null/empty = explicit transparent. We do NOT paint a white substrate
  // when the user asked for "no fill" — they want the dock chrome behind
  // the glyph.
  const ringIsTransparent = ringColor === null || ringColor === "";
  const fillIsTransparent = fillColor === null || fillColor === "";
  const effectiveRing = ringIsTransparent ? null : ringColor;
  const effectiveFill = fillIsTransparent ? null : fillColor;
  // Glyph color contract:
  //   explicit textColor → use it
  //   transparent fill   → auto-contrast off the ring (or white if also
  //                        transparent, since the dock chrome is dark)
  //   else               → match the ring (existing UX)
  const glyphColor = textColor
    ? textColor
    : fillIsTransparent
      ? effectiveRing
        ? pickContrastTextColor(effectiveRing)
        : "#ffffff"
      : (effectiveRing ?? "#000000");
  const needsOutline =
    fillIsTransparent &&
    typeof glyphColor === "string" &&
    glyphColor.toLowerCase() === "#ffffff";
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      title={title}
      data-active={active}
      data-node-dock-node-id={nodeId}
      className={`relative flex min-w-[36px] max-w-[56px] flex-col items-center justify-center gap-0.5 rounded-sm border border-transparent px-1 py-0.5 transition-colors ${
        dragging
          ? "scale-[1.03] cursor-grabbing border-[var(--accent)] bg-[var(--bg-elev-1)] shadow-[0_8px_18px_rgba(0,0,0,0.35)]"
          : active
          ? "after:absolute after:bottom-0 after:left-1 after:right-1 after:h-[2px] after:bg-[var(--accent)]"
          : "border-transparent hover:border-[var(--border-2)] hover:bg-[var(--bg-elev-1)]"
      }`}
    >
      {/* Two-layer wrapper: outer span = opaque white "paper" backdrop so a
          semi-transparent or null fill_color renders against white instead of
          the dock's dark chrome — matches the canvas appearance. Inner div
          carries the user-chosen fill on top of that substrate. */}
      <span
        aria-hidden="true"
        className={`relative flex h-[16px] w-[16px] flex-shrink-0 items-center justify-center ${
          isFullbleed ? "" : "overflow-hidden rounded-full"
        }`}
        style={{
          border:
            isFullbleed || !effectiveRing
              ? "0"
              : `2px solid ${effectiveRing}`,
          // White paper substrate ONLY when the user has a real fill —
          // otherwise let the dock chrome show through as requested by
          // a transparent-fill choice.
          backgroundColor:
            isFullbleed || fillIsTransparent ? "transparent" : "#ffffff",
        }}
      >
        {!isFullbleed && effectiveFill ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full"
            style={{ backgroundColor: effectiveFill }}
          />
        ) : null}
        {iconUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL is runtime data
          <img
            src={iconUrl}
            alt=""
            className={
              isFullbleed
                ? "relative z-[1] h-full w-full object-contain"
                : "relative z-[1] h-full w-full object-cover"
            }
            style={{ transform: iconTransform, transformOrigin: "center center" }}
            draggable={false}
          />
        ) : glyphText ? (
          <span
            className="relative z-[1] select-none font-bold leading-none"
            style={{
              color: glyphColor,
              fontSize: "8px",
              fontFamily: '"Geist Mono", monospace',
              letterSpacing: 0,
              WebkitTextStroke: needsOutline ? "1px #000" : undefined,
              paintOrder: needsOutline ? "stroke fill" : undefined,
            }}
          >
            {glyphText.slice(0, 2)}
          </span>
        ) : null}
      </span>
      <span
        className="max-w-full truncate text-[9px] font-medium leading-tight text-[var(--text-primary)]"
        title={label}
      >
        {label}
      </span>
    </button>
  );
}

function firstLetter(name: string | null | undefined): string {
  if (!name) return "";
  // Case-preserving fallback — match whatever the user named the category.
  return name.trim().charAt(0);
}

type TemplateDropupProps = {
  templates: TemplateRecord[];
  activeTemplateId: string | null;
  onChange: (id: string | null) => void;
};

function TemplateDropup({ templates, activeTemplateId, onChange }: TemplateDropupProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const activeTemplate = templates.find((t) => t.id === activeTemplateId) ?? null;
  const disabled = templates.length === 0;

  useEffect(() => {
    if (!open) return;
    function onDocPointer(e: PointerEvent) {
      if (!wrapperRef.current) return;
      if (!wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onDocPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (disabled) return;
    console.log("[node-dock] template dropup", { open: !open });
    setOpen((v) => !v);
  }

  function pick(id: string | null) {
    setOpen(false);
    onChange(id);
  }

  return (
    <div
      ref={wrapperRef}
      className="relative flex flex-col justify-center border-l border-r border-[var(--border-1)] px-1"
    >
      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        data-open={open}
        className="flex min-w-[64px] items-center gap-1 rounded-sm px-1 py-1 text-left transition-colors hover:bg-[var(--bg-elev-1)] disabled:opacity-50"
        title={activeTemplate?.name ?? "Template"}
      >
        <span className="truncate text-[10px] font-medium text-[var(--text-primary)]">
          {activeTemplate?.name ?? "— None —"}
        </span>
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className={`h-2.5 w-2.5 flex-shrink-0 text-[var(--text-muted)] transition-transform ${
            open ? "rotate-0" : "rotate-180"
          }`}
        >
          <path
            d="M4 10 8 6l4 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && templates.length > 0 ? (
        <div
          role="menu"
          className="absolute bottom-full left-1/2 z-40 mb-1 w-[160px] max-w-[calc(100vw-40px)] -translate-x-1/2 overflow-hidden rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-0.5 shadow-[0_10px_24px_rgba(0,0,0,0.55)] backdrop-blur"
        >
          {templates.map((t) => {
            const isActive = t.id === activeTemplateId;
            return (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                onClick={() => pick(t.id)}
                className={`flex w-full items-center justify-between gap-1.5 rounded-sm px-2 py-1 text-left text-[10.5px] transition-colors ${
                  isActive
                    ? "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--text-primary)]"
                    : "text-[var(--text-primary)] hover:bg-[var(--bg-elev-1)]"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className="shrink-0 text-[9px] tabular-nums text-[var(--text-muted)]">
                  {t.nodeTypes.length}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
