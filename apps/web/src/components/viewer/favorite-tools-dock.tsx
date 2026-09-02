"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  chooseFavoriteDockPlacement,
  getFavoriteToolsStore,
  useFavoriteTools,
  type FavoriteDockPlacement,
  type FavoriteToolPreset,
  type FavoriteToolsStore,
} from "./favorite-tools-store";
import { VIEWER_TOOLS, ViewerToolIcon, type ToolId } from "./viewer-toolbar";
import {
  getStrokeStyleStore,
  useStrokeStyles,
} from "./stroke-layer/stroke-style-store";

type Props = {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  selectedNodeTypeId: string | null;
  onNodeTypeChange: (nodeTypeId: string | null) => void;
  store?: FavoriteToolsStore;
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  target: FavoriteDockPlacement;
};

export function FavoriteToolsDock({
  activeTool,
  onToolChange,
  selectedNodeTypeId,
  onNodeTypeChange,
  store: suppliedStore,
}: Props) {
  const store = suppliedStore ?? getFavoriteToolsStore();
  const state = useFavoriteTools(store);
  const strokeStyles = useStrokeStyles();
  const strokeStore = getStrokeStyleStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const placementAtPointer = (x: number, y: number) => {
    const measured = shellRef.current?.parentElement?.getBoundingClientRect();
    const root =
      measured && measured.width > 0 && measured.height > 0
        ? measured
        : {
            left: 0,
            top: 0,
            width: window.innerWidth,
            height: window.innerHeight,
          };
    const localX = Math.min(root.width, Math.max(0, x - root.left));
    const localY = Math.min(root.height, Math.max(0, y - root.top));
    return chooseFavoriteDockPlacement(localX, localY, root.width, root.height);
  };

  const dockAtPointer = (x: number, y: number) => {
    store.setPlacement(placementAtPointer(x, y));
  };

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!drag) return;
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      setDrag((current) =>
        current
          ? {
              ...current,
              x: event.clientX,
              y: event.clientY,
              target: placementAtPointer(event.clientX, event.clientY),
            }
          : current,
      );
    };
    const finish = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      const moved = Math.hypot(
        event.clientX - drag.startX,
        event.clientY - drag.startY,
      );
      if (moved >= 8) dockAtPointer(event.clientX, event.clientY);
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  });

  if (!state.visible) return null;

  const vertical = state.placement !== "bottom";
  const shellClass =
    state.placement === "left"
      ? "pointer-events-none absolute bottom-3 left-2 top-3 z-[75] flex items-center"
      : state.placement === "right"
        ? "pointer-events-none absolute bottom-3 right-[calc(max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))+0.5rem)] top-3 z-[75] flex items-center transition-[right] duration-200 ease-out"
        : "pointer-events-none absolute bottom-0 left-0 right-[max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))] z-[75] flex h-13 items-center border-t border-[var(--border-1)] bg-[var(--bg-chrome)] px-2 shadow-[0_-8px_24px_rgba(0,0,0,0.2)] transition-[right] duration-200 ease-out";
  const dragTransform = drag
    ? `translate(${drag.x - drag.startX}px, ${drag.y - drag.startY}px)`
    : undefined;

  const applyFavorite = (favorite: FavoriteToolPreset) => {
    if (favorite.strokeStyle) {
      if (favorite.tool === "highlighter") {
        strokeStore.setHighlighterStyle(favorite.strokeStyle);
      } else if (favorite.tool === "text" || favorite.tool === "callout") {
        strokeStore.setTextStyle(favorite.strokeStyle);
      } else {
        strokeStore.setPenStyle(favorite.strokeStyle);
      }
    }
    if (favorite.eraserSettings) {
      strokeStore.setEraserSettings(favorite.eraserSettings);
    }
    if (favorite.tool === "place-node") {
      onNodeTypeChange(favorite.nodeTypeId ?? null);
    }
    onToolChange(favorite.tool);
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic test events cannot claim pointer capture.
    }
    setMenuOpen(false);
    setDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      target: state.placement,
    });
  };

  return (
    <>
      {drag ? <FavoriteDockDropZones active={drag.target} /> : null}
      <div
        ref={shellRef}
        className={shellClass}
        data-favorite-dock-shell={state.placement}
      >
        <div
          ref={dockRef}
          data-testid="favorite-tools-dock"
          data-placement={state.placement}
          className={`pointer-events-auto relative flex items-center ${
            vertical
              ? "h-56 max-h-full w-11 flex-col rounded-md border border-[var(--border-1)] bg-[color-mix(in_srgb,var(--bg-elev-1)_96%,transparent)] p-0.5 shadow-[0_12px_32px_rgba(0,0,0,0.42)] backdrop-blur-md"
              : "h-full w-full flex-row justify-center bg-transparent px-2"
          }`}
          style={{ transform: dragTransform }}
        >
          <button
            type="button"
            aria-label="Move pinned tools"
            title="Drag pinned tools"
            onPointerDown={handlePointerDown}
            onPointerCancel={() => setDrag(null)}
            className={`flex touch-none cursor-grab items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] active:cursor-grabbing ${
              vertical ? "h-8 w-9" : "h-9 w-7"
            }`}
          >
            <GripIcon vertical={vertical} />
          </button>

          <span
            className={
              vertical
                ? "mx-1 mb-1 h-px w-8 bg-[var(--border-1)]"
                : "mx-1 h-8 w-px bg-[var(--border-1)]"
            }
          />

          <div
            className={`flex items-center gap-1 ${
              vertical
                ? "min-h-0 flex-1 flex-col overflow-y-auto"
                : "max-w-[min(60vw,560px)] flex-row overflow-x-auto"
            } [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
          >
            {state.favorites.length === 0 ? (
              <span className="px-2 py-1 text-center text-[10px] leading-tight text-[var(--text-muted)]">
                Pin a tool
              </span>
            ) : null}
            {state.favorites.map((favorite) => {
              const tool = VIEWER_TOOLS.find(
                (item) => item.id === favorite.tool,
              );
              if (!tool) return null;
              const active =
                activeTool === favorite.tool &&
                favoriteMatchesCurrent(
                  favorite,
                  strokeStyles,
                  selectedNodeTypeId,
                );
              const badge =
                favorite.strokeStyle?.widthPx ??
                favorite.eraserSettings?.radiusPx;
              return (
                <div key={favorite.id} className="relative shrink-0">
                  <button
                    type="button"
                    aria-label={`Use pinned ${favorite.label}`}
                    aria-pressed={active}
                    title={favorite.label}
                    onClick={() => applyFavorite(favorite)}
                    className="relative flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <ViewerToolIcon icon={tool.icon} />
                    {favorite.strokeStyle ? (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 left-1 h-2.5 w-2.5 rounded-full border border-white/70"
                        style={{ backgroundColor: favorite.strokeStyle.color }}
                      />
                    ) : null}
                    {badge ? (
                      <span className="absolute right-0.5 top-0.5 min-w-3.5 rounded bg-[var(--bg-chrome)] px-0.5 text-center text-[8px] leading-3.5 text-[var(--text-muted)]">
                        {badge}
                      </span>
                    ) : null}
                  </button>
                  {editing ? (
                    <button
                      type="button"
                      aria-label={`Remove pinned ${favorite.label}`}
                      title={`Remove ${favorite.label}`}
                      onClick={() => store.removeFavorite(favorite.id)}
                      className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border-1)] bg-[var(--bg-chrome)] text-[10px] leading-none text-[var(--text-secondary)] shadow"
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>

          <span
            className={
              vertical
                ? "mx-1 mt-1 h-px w-8 bg-[var(--border-1)]"
                : "mx-1 h-8 w-px bg-[var(--border-1)]"
            }
          />

          <button
            type="button"
            aria-label="Pinned tools options"
            aria-expanded={menuOpen}
            title="Pinned tools options"
            onClick={() => setMenuOpen((open) => !open)}
            className={`flex items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${
              vertical ? "h-9 w-9" : "h-9 w-8"
            }`}
          >
            <MoreIcon />
          </button>

          {menuOpen ? (
            <div
              role="menu"
              aria-label="Pinned tools options"
              className={`absolute z-10 w-44 rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-2)] p-1 shadow-xl ${menuPositionClass(
                state.placement,
              )}`}
            >
              {(["left", "right", "bottom"] as const).map((placement) => (
                <button
                  key={placement}
                  type="button"
                  role="menuitemradio"
                  aria-checked={state.placement === placement}
                  onClick={() => {
                    store.setPlacement(placement);
                    setMenuOpen(false);
                  }}
                  className="flex h-8 w-full items-center justify-between rounded px-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
                >
                  Dock {placement}
                  {state.placement === placement ? "✓" : ""}
                </button>
              ))}
              <span className="my-1 block h-px bg-[var(--border-1)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setEditing((value) => !value);
                  setMenuOpen(false);
                }}
                className="flex h-8 w-full items-center rounded px-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
              >
                {editing ? "Done editing" : "Edit pinned tools"}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => store.setVisible(false)}
                className="flex h-8 w-full items-center rounded px-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
              >
                Hide pinned tools
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

function FavoriteDockDropZones({ active }: { active: FavoriteDockPlacement }) {
  return (
    <div
      data-testid="favorite-tools-drop-zones"
      className="pointer-events-none absolute inset-0 z-[74]"
      aria-hidden="true"
    >
      <DropZone
        label="Pin left"
        className="left-2 top-1/2 h-56 w-11 -translate-y-1/2"
        active={active === "left"}
      />
      <DropZone
        label="Pin right"
        className="right-[calc(max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))+0.5rem)] top-1/2 h-56 w-11 -translate-y-1/2"
        active={active === "right"}
      />
      <DropZone
        label="Pin to bottom bar"
        className="bottom-0 left-0 right-[max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))] h-13"
        active={active === "bottom"}
      />
    </div>
  );
}

function DropZone({
  label,
  className,
  active,
}: {
  label: string;
  className: string;
  active: boolean;
}) {
  return (
    <div
      className={`absolute flex items-center justify-center overflow-hidden rounded-md border-2 border-dashed px-1 text-center text-[10px] font-semibold leading-tight transition-colors ${className} ${
        active
          ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_24%,transparent)] text-white"
          : "border-white/25 bg-black/35 text-white/65"
      }`}
    >
      {label}
    </div>
  );
}

function favoriteMatchesCurrent(
  favorite: FavoriteToolPreset,
  strokeStyles: ReturnType<typeof useStrokeStyles>,
  selectedNodeTypeId: string | null,
) {
  if (favorite.tool === "pen" || favorite.tool.startsWith("shape-")) {
    return styleMatches(favorite.strokeStyle, strokeStyles.pen);
  }
  if (favorite.tool === "highlighter") {
    return styleMatches(favorite.strokeStyle, strokeStyles.highlighter);
  }
  if (favorite.tool === "text" || favorite.tool === "callout") {
    return styleMatches(favorite.strokeStyle, strokeStyles.text);
  }
  if (favorite.tool === "eraser") {
    return (
      favorite.eraserSettings?.mode === strokeStyles.eraser.mode &&
      favorite.eraserSettings?.radiusPx === strokeStyles.eraser.radiusPx
    );
  }
  if (favorite.tool === "place-node") {
    return (favorite.nodeTypeId ?? null) === selectedNodeTypeId;
  }
  return true;
}

function styleMatches(
  left: FavoriteToolPreset["strokeStyle"],
  right: NonNullable<FavoriteToolPreset["strokeStyle"]>,
) {
  return (
    left?.color === right.color &&
    left?.widthPx === right.widthPx &&
    left?.opacity === right.opacity
  );
}

function menuPositionClass(placement: FavoriteDockPlacement) {
  if (placement === "left") return "left-full top-0 ml-2";
  if (placement === "right") return "right-full top-0 mr-2";
  return "bottom-full left-1/2 mb-2 -translate-x-1/2";
}

function GripIcon({ vertical }: { vertical: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4">
      {(vertical
        ? [
            [5, 4],
            [11, 4],
            [5, 8],
            [11, 8],
            [5, 12],
            [11, 12],
          ]
        : [
            [4, 5],
            [4, 11],
            [8, 5],
            [8, 11],
            [12, 5],
            [12, 11],
          ]
      ).map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1" fill="currentColor" />
      ))}
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4">
      <circle cx="3" cy="8" r="1.1" fill="currentColor" />
      <circle cx="8" cy="8" r="1.1" fill="currentColor" />
      <circle cx="13" cy="8" r="1.1" fill="currentColor" />
    </svg>
  );
}
