"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Plus, X } from "lucide";
import { MorphIcon } from "morphicons/react";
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
  target: FavoriteDockPlacement | null;
  rootLeft: number;
  rootTop: number;
  rootWidth: number;
  rootHeight: number;
  sourcePlacement: FavoriteDockPlacement;
};

const DROP_SETTLE_MS = 150;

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
  const [settling, setSettling] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const wasVisibleRef = useRef(state.visible && state.favorites.length > 0);
  const controlOpen = menuOpen || editing;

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

  useEffect(() => {
    if (!menuOpen && !editing) return;
    const close = (event: MouseEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setEditing(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [editing, menuOpen]);

  useEffect(() => {
    const visible = state.visible && state.favorites.length > 0;
    if (visible && !wasVisibleRef.current) {
      dockRef.current?.animate(
        [
          { opacity: 0, transform: "scale(0.82)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        {
          duration: prefersReducedMotion() ? 0 : 190,
          easing: "cubic-bezier(0.2, 0.9, 0.25, 1.15)",
        },
      );
    }
    wasVisibleRef.current = visible;
  }, [state.favorites.length, state.visible]);

  useEffect(() => {
    if (!drag || settling) return;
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
      const target = placementAtPointer(event.clientX, event.clientY);
      if (moved >= 8 && target) {
        store.setPlacement(target);
        if (!prefersReducedMotion()) {
          setSettling(true);
          settleTimerRef.current = window.setTimeout(() => {
            setDrag(null);
            setSettling(false);
            settleTimerRef.current = null;
          }, DROP_SETTLE_MS);
          return;
        }
      }
      setDrag(null);
    };
    const cancel = (event: globalThis.PointerEvent) => {
      if (event.pointerId === drag.pointerId) setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [drag, settling, store]);

  useEffect(
    () => () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    },
    [],
  );

  if (!state.visible || state.favorites.length === 0) return null;

  const vertical = state.placement !== "bottom";
  const shellClass =
    state.placement === "left"
      ? "pointer-events-none absolute bottom-3 left-2 top-3 z-[75] flex items-center"
      : state.placement === "right"
        ? "pointer-events-none absolute bottom-3 right-[calc(max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))+0.5rem)] top-3 z-[75] flex items-center transition-[right] duration-200 ease-out"
        : "pointer-events-none absolute bottom-0 left-0 right-[max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))] z-[75] flex h-[49px] items-center border-t border-[var(--border-1)] bg-[var(--bg-chrome)] shadow-[0_-8px_24px_rgba(0,0,0,0.2)] transition-[right] duration-200 ease-out";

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
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setSettling(false);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic test events cannot claim pointer capture.
    }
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
    setMenuOpen(false);
    setDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      target: null,
      rootLeft: root.left,
      rootTop: root.top,
      rootWidth: root.width,
      rootHeight: root.height,
      sourcePlacement: state.placement,
    });
  };

  const closeControl = () => {
    setMenuOpen(false);
    setEditing(false);
  };

  const removeFavorite = (favorite: FavoriteToolPreset) => {
    if (state.favorites.length > 1) {
      store.removeFavorite(favorite.id);
      return;
    }
    closeControl();
    const animation = dockRef.current?.animate(
      [
        { opacity: 1, transform: "scale(1)", filter: "blur(0px)" },
        { opacity: 0, transform: "scale(0.72)", filter: "blur(3px)" },
      ],
      {
        duration: prefersReducedMotion() ? 0 : 180,
        easing: "cubic-bezier(0.4, 0, 1, 1)",
        fill: "forwards",
      },
    );
    if (!animation) {
      store.removeFavorite(favorite.id);
      return;
    }
    void animation.finished
      .catch(() => undefined)
      .then(() => store.removeFavorite(favorite.id));
  };

  return (
    <>
      {drag ? (
        <>
          {!settling ? <FavoriteDockDropZones active={drag.target} /> : null}
          <FavoriteDockDragPreview
            drag={drag}
            favorites={state.favorites}
            activeTool={activeTool}
            strokeStyles={strokeStyles}
            selectedNodeTypeId={selectedNodeTypeId}
            settling={settling}
          />
        </>
      ) : null}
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
              ? "h-72 max-h-full w-10 flex-col rounded-md border border-[var(--border-1)] bg-[color-mix(in_srgb,var(--bg-elev-1)_96%,transparent)] p-0.5 shadow-[0_12px_32px_rgba(0,0,0,0.42)] backdrop-blur-md"
              : "h-full w-full flex-row justify-center bg-transparent px-2"
          } ${
            drag
              ? settling
                ? "pointer-events-none opacity-100"
                : "pointer-events-none opacity-0"
              : "opacity-100"
          } transition-opacity duration-150 ease-out`}
          data-dragging={drag ? "true" : "false"}
          data-settling={settling ? "true" : "false"}
        >
          <button
            type="button"
            aria-label="Move pinned tools"
            title="Drag pinned tools"
            onPointerDown={handlePointerDown}
            onPointerCancel={() => setDrag(null)}
            className={`flex touch-none cursor-grab items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] active:cursor-grabbing ${
              vertical ? "order-5 h-8 w-8" : "order-1 h-9 w-7"
            }`}
          >
            <GripIcon vertical={vertical} />
          </button>

          <span
            className={
              vertical
                ? "order-4 mx-1 mt-1 h-px w-7 bg-[var(--border-1)]"
                : "order-2 mx-1 h-8 w-px bg-[var(--border-1)]"
            }
          />

          <div
            className={`flex items-center gap-0.5 ${
              vertical
                ? "order-1 min-h-0 flex-1 flex-col overflow-y-auto"
                : "order-3 max-w-[min(60vw,560px)] flex-row overflow-x-auto"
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
              return (
                <div key={favorite.id} className="relative shrink-0">
                  <button
                    type="button"
                    aria-label={`Use pinned ${favorite.label}`}
                    aria-pressed={active}
                    title={favorite.label}
                    onClick={() => applyFavorite(favorite)}
                    className="relative flex h-8 w-8 items-center justify-center rounded-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <FavoriteToolFace favorite={favorite} tool={tool} />
                  </button>
                  {editing ? (
                    <button
                      type="button"
                      aria-label={`Remove pinned ${favorite.label}`}
                      title={`Remove ${favorite.label}`}
                      onClick={() => removeFavorite(favorite)}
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
                ? "order-2 mx-1 mt-1 h-px w-7 bg-[var(--border-1)]"
                : "order-4 mx-1 h-8 w-px bg-[var(--border-1)]"
            }
          />

          <button
            type="button"
            aria-label={
              controlOpen
                ? "Close pinned tools options"
                : "Add or manage pinned tools"
            }
            aria-expanded={menuOpen}
            title={
              controlOpen
                ? "Close pinned tools options"
                : "Add or manage pinned tools"
            }
            data-control-state={controlOpen ? "close" : "add"}
            onClick={() => {
              if (controlOpen) closeControl();
              else setMenuOpen(true);
            }}
            className={`order-3 flex items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${
              vertical ? "h-8 w-8" : "order-5 h-9 w-8"
            }`}
          >
            <MorphIcon
              icon={controlOpen ? X : Plus}
              size={16}
              strokeWidth={1.5}
              spring="snappy"
              reducedMotion="user"
            />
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

function FavoriteDockDropZones({
  active,
}: {
  active: FavoriteDockPlacement | null;
}) {
  return (
    <div
      data-testid="favorite-tools-drop-zones"
      className="pointer-events-none absolute inset-0 z-[74] bg-black/55"
      aria-hidden="true"
    >
      <DropZone
        placement="left"
        className="left-2 top-1/2 h-72 w-10 -translate-y-1/2"
        active={active === "left"}
      />
      <DropZone
        placement="right"
        className="right-[calc(max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))+0.5rem)] top-1/2 h-72 w-10 -translate-y-1/2"
        active={active === "right"}
      />
      <DropZone
        placement="bottom"
        className="bottom-0 left-0 right-[max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))] h-[49px]"
        active={active === "bottom"}
      />
    </div>
  );
}

function DropZone({
  placement,
  className,
  active,
}: {
  placement: FavoriteDockPlacement;
  className: string;
  active: boolean;
}) {
  return (
    <div
      data-testid={`favorite-tools-drop-zone-${placement}`}
      data-active={active ? "true" : "false"}
      className={`absolute flex items-center justify-center overflow-hidden transition-[background-color,box-shadow,opacity] duration-150 ${className} ${
        active
          ? placement === "bottom"
            ? "border-t-2 border-dashed border-[var(--accent)] bg-[color-mix(in_srgb,var(--bg-chrome)_88%,transparent)] opacity-100"
            : "rounded-md border-2 border-dashed border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] opacity-100"
          : placement === "bottom"
            ? "border-t border-dashed border-[color-mix(in_srgb,var(--accent)_60%,transparent)] bg-[color-mix(in_srgb,var(--bg-chrome)_50%,transparent)] opacity-70"
            : "rounded-md border-2 border-dashed border-[color-mix(in_srgb,var(--accent)_60%,transparent)] bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] opacity-70"
      }`}
    />
  );
}

function FavoriteDockDragPreview({
  drag,
  favorites,
  activeTool,
  strokeStyles,
  selectedNodeTypeId,
  settling,
}: {
  drag: DragState;
  favorites: FavoriteToolPreset[];
  activeTool: ToolId;
  strokeStyles: ReturnType<typeof useStrokeStyles>;
  selectedNodeTypeId: string | null;
  settling: boolean;
}) {
  const placement = drag.target;
  const previewPlacement = placement ?? drag.sourcePlacement;
  const vertical = previewPlacement !== "bottom";
  const pickupScale = drag.sourcePlacement === "bottom" ? 0.95 : 1.05;
  const positionClass =
    placement === "left"
      ? "left-2 top-1/2 -translate-y-1/2"
      : placement === "right"
        ? "right-[calc(max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))+0.5rem)] top-1/2 -translate-y-1/2"
        : placement === "bottom"
          ? "bottom-0 left-0 right-[max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))]"
          : "";
  const freeLeft = Math.min(
    Math.max(8, drag.x - drag.rootLeft - 20),
    Math.max(8, drag.rootWidth - 48),
  );
  const freeTop = Math.min(
    Math.max(8, drag.y - drag.rootTop - (vertical ? 272 : 24)),
    Math.max(8, drag.rootHeight - (vertical ? 296 : 57)),
  );
  return (
    <div
      data-testid="favorite-tools-drag-preview"
      data-placement={placement ?? "free"}
      data-source-placement={drag.sourcePlacement}
      data-pickup-scale={pickupScale}
      aria-hidden="true"
      style={
        placement
          ? undefined
          : {
              left: 0,
              top: 0,
              transform: `translate3d(${freeLeft}px, ${freeTop}px, 0) scale(${pickupScale})`,
            }
      }
      className={`pointer-events-none absolute z-[90] flex origin-center will-change-transform items-center overflow-hidden bg-[color-mix(in_srgb,var(--bg-elev-1)_97%,transparent)] text-[var(--text-secondary)] shadow-[0_16px_38px_rgba(0,0,0,0.48)] transition-[opacity,transform] duration-150 ease-out ${settling ? "opacity-0" : "opacity-100"} ${positionClass} ${
        vertical
          ? "h-72 w-10 flex-col rounded-md border border-[var(--border-1)] p-0.5"
          : placement === "bottom"
            ? "h-[49px] flex-row justify-center border-t border-[var(--border-1)] px-2"
            : "h-[45px] w-max flex-row justify-center rounded-md border border-[var(--border-1)] px-1"
      }`}
      data-settling={settling ? "true" : "false"}
    >
      {favorites.slice(0, 7).map((favorite) => {
        const tool = VIEWER_TOOLS.find((item) => item.id === favorite.tool);
        if (!tool) return null;
        const active =
          activeTool === favorite.tool &&
          favoriteMatchesCurrent(favorite, strokeStyles, selectedNodeTypeId);
        return (
          <span
            key={favorite.id}
            data-preview-favorite={favorite.id}
            data-active={active ? "true" : "false"}
            aria-pressed={active}
            className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-[var(--text-secondary)] transition-colors aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)] ${
              vertical ? "order-1" : "order-3"
            }`}
          >
            <FavoriteToolFace favorite={favorite} tool={tool} />
          </span>
        );
      })}
      <span
        className={`shrink-0 bg-[var(--border-1)] ${
          vertical
            ? "order-2 mx-1 mt-auto h-px w-7"
            : "order-2 mx-1 h-8 w-px"
        }`}
      />
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center text-[var(--text-muted)] ${
          vertical
            ? "order-3"
            : "order-5"
        }`}
      >
        <PlusIcon />
      </span>
      <span
        className={`shrink-0 bg-[var(--border-1)] ${
          vertical
            ? "order-4 mx-1 h-px w-7"
            : "order-4 mx-1 h-8 w-px"
        }`}
      />
      <span
        className={`flex shrink-0 items-center justify-center border-[var(--border-1)] text-[var(--text-muted)] ${
          vertical ? "order-5 h-8 w-8" : "order-1 h-9 w-7"
        }`}
      >
        <GripIcon vertical={vertical} />
      </span>
    </div>
  );
}

function FavoriteToolFace({
  favorite,
  tool,
}: {
  favorite: FavoriteToolPreset;
  tool: (typeof VIEWER_TOOLS)[number];
}) {
  const badge =
    favorite.strokeStyle?.widthPx ?? favorite.eraserSettings?.radiusPx;
  return (
    <>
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
    </>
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

function PlusIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4">
      <path
        d="M8 3v10M3 8h10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}
