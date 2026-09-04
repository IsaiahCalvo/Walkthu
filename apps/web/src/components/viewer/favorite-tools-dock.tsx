"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { Plus, X } from "lucide";
import { MorphIcon } from "morphicons/react";
import {
  chooseFavoriteDockPlacementForBounds,
  getFavoriteDockSnapDistances,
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
  target: FavoriteDockPlacement | null;
  sourcePlacement: FavoriteDockPlacement;
};

type DockRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type DragGeometry = {
  root: DockRect;
  origin: DockRect;
  rightInset: number;
};

const DROP_ANIMATION_MS = 260;
const SIDE_MAGNET_STRENGTH = 0.86;
const BOTTOM_MAGNET_STRENGTH = 0.56;
const BOTTOM_DOCK_HEIGHT = 48;
const SIDE_DOCK_WIDTH = 40;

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
  const dropCleanupRef = useRef<(() => void) | null>(null);
  const pointerPositionRef = useRef({ x: 0, y: 0 });
  const dragGeometryRef = useRef<DragGeometry | null>(null);
  const wasVisibleRef = useRef(state.visible && state.favorites.length > 0);
  const controlOpen = menuOpen || editing;

  const placementAtPointer = useCallback((x: number, y: number) => {
    const geometry = dragGeometryRef.current;
    const measured =
      geometry?.root ?? shellRef.current?.parentElement?.getBoundingClientRect();
    const root =
      measured && measured.width > 0 && measured.height > 0
        ? measured
        : {
            left: 0,
            top: 0,
            width: window.innerWidth,
            height: window.innerHeight,
          };
    if (!drag || !geometry) {
      const localX = Math.min(root.width, Math.max(0, x - root.left));
      const localY = Math.min(root.height, Math.max(0, y - root.top));
      return chooseFavoriteDockPlacementForBounds(
        { left: localX, right: localX, bottom: localY },
        root.width,
        root.height,
      );
    }

    const scale = drag.sourcePlacement === "bottom" ? 0.95 : 1.1;
    const centerX =
      geometry.origin.left - root.left +
      geometry.origin.width / 2 +
      x -
      drag.startX;
    const centerY =
      geometry.origin.top - root.top +
      geometry.origin.height / 2 +
      y -
      drag.startY;
    return chooseFavoriteDockPlacementForBounds(
      {
        left: centerX - (geometry.origin.width * scale) / 2,
        right: centerX + (geometry.origin.width * scale) / 2,
        bottom: centerY + (geometry.origin.height * scale) / 2,
      },
      root.width,
      root.height,
      geometry.rightInset,
    );
  }, [drag]);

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
    const moveDock = (
      x: number,
      y: number,
      target: FavoriteDockPlacement | null,
    ) => {
      pointerPositionRef.current = { x, y };
      const scale = drag.sourcePlacement === "bottom" ? 0.95 : 1.1;
      const directX = x - drag.startX;
      const directY = y - drag.startY;
      const geometry = dragGeometryRef.current;
      const magnetic =
        target &&
        geometry &&
        geometry.origin.width > 0 &&
        geometry.origin.height > 0
          ? getMagnetizedTranslation(
              directX,
              directY,
              target,
              geometry,
              scale,
            )
          : { x: directX, y: directY };
      if (dockRef.current) {
        dockRef.current.style.transform = `translate3d(${magnetic.x}px, ${magnetic.y}px, 0) scale(${scale})`;
      }
    };
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      const target = placementAtPointer(event.clientX, event.clientY);
      moveDock(event.clientX, event.clientY, target);
      setDrag((current) =>
        current && current.target !== target ? { ...current, target } : current,
      );
    };
    const settle = (x: number, y: number, allowDrop: boolean) => {
      const dock = dockRef.current;
      const moved = Math.hypot(
        x - drag.startX,
        y - drag.startY,
      );
      const target =
        allowDrop && moved >= 8 ? placementAtPointer(x, y) : null;
      if (!dock) {
        if (target) store.setPlacement(target);
        dragGeometryRef.current = null;
        setDrag(null);
        return;
      }

      moveDock(x, y, target);
      const from = dock.getBoundingClientRect();
      dock.style.transform = "none";

      flushSync(() => {
        setSettling(true);
        if (target) store.setPlacement(target);
      });

      const to = dock.getBoundingClientRect();
      const canAnimate =
        !prefersReducedMotion() &&
        from.width > 0 &&
        from.height > 0 &&
        to.width > 0 &&
        to.height > 0;

      if (!canAnimate) {
        dock.style.removeProperty("transform");
        dock.style.removeProperty("transform-origin");
        dragGeometryRef.current = null;
        setDrag(null);
        setSettling(false);
        return;
      }

      dock.style.transition = "none";
      dock.style.transformOrigin = "top left";
      dock.style.transform = `translate3d(${from.left - to.left}px, ${from.top - to.top}px, 0) scale(${from.width / to.width}, ${from.height / to.height})`;
      void dock.getBoundingClientRect();

      let finished = false;
      let frame = 0;
      let timer = 0;
      const complete = () => {
        if (finished) return;
        finished = true;
        window.cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        dock.removeEventListener("transitionend", onTransitionEnd);
        dock.style.removeProperty("transition");
        dock.style.removeProperty("transform");
        dock.style.removeProperty("transform-origin");
        dropCleanupRef.current = null;
        dragGeometryRef.current = null;
        setDrag(null);
        setSettling(false);
      };
      const onTransitionEnd = (event: TransitionEvent) => {
        if (event.target === dock && event.propertyName === "transform") {
          complete();
        }
      };
      dock.addEventListener("transitionend", onTransitionEnd);
      frame = window.requestAnimationFrame(() => {
        dock.style.transition = `transform ${DROP_ANIMATION_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
        dock.style.transform = "translate3d(0, 0, 0) scale(1, 1)";
      });
      timer = window.setTimeout(complete, DROP_ANIMATION_MS + 80);
      dropCleanupRef.current = complete;
    };
    const finish = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      settle(event.clientX, event.clientY, true);
    };
    const cancel = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      settle(pointerPositionRef.current.x, pointerPositionRef.current.y, false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [drag, placementAtPointer, settling, store]);

  useEffect(() => {
    return () => dropCleanupRef.current?.();
  }, []);

  if (!state.visible || state.favorites.length === 0) return null;

  const previewPlacement = drag?.target ?? state.placement;
  const vertical = previewPlacement !== "bottom";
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
    dropCleanupRef.current?.();
    setSettling(false);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic test events cannot claim pointer capture.
    }
    setMenuOpen(false);
    pointerPositionRef.current = { x: event.clientX, y: event.clientY };
    if (dockRef.current) {
      const root = shellRef.current?.parentElement?.getBoundingClientRect();
      const origin = dockRef.current.getBoundingClientRect();
      dragGeometryRef.current = {
        root:
          root && root.width > 0 && root.height > 0
            ? root
            : {
                left: 0,
                top: 0,
                width: window.innerWidth,
                height: window.innerHeight,
              },
        origin,
        rightInset: getRightRailInset(shellRef.current?.parentElement),
      };
      const scale = state.placement === "bottom" ? 0.95 : 1.1;
      dockRef.current.style.transformOrigin = "center";
      dockRef.current.style.transform = `translate3d(0px, 0px, 0) scale(${scale})`;
    }
    setDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      target: null,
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
      <FavoriteDockDropZones
        active={drag?.target ?? null}
        visible={Boolean(drag && !settling)}
      />
      <div
        ref={shellRef}
        className={`${shellClass} ${state.placement === "bottom" ? "justify-center" : ""}`}
        data-favorite-dock-shell={state.placement}
      >
        <div
          ref={dockRef}
          data-testid="favorite-tools-dock"
          data-placement={state.placement}
          data-preview-placement={previewPlacement}
          className={`pointer-events-auto relative flex items-center ${
            vertical
              ? `h-72 w-10 flex-col rounded-md border border-[var(--border-1)] bg-[color-mix(in_srgb,var(--bg-elev-1)_96%,transparent)] p-0.5 shadow-[0_12px_32px_rgba(0,0,0,0.42)] backdrop-blur-md ${drag && state.placement === "bottom" ? "" : "max-h-full"}`
              : drag
                ? "h-12 w-max flex-row justify-center rounded-md border border-[var(--border-1)] bg-[color-mix(in_srgb,var(--bg-elev-1)_97%,transparent)] px-2 shadow-[0_12px_32px_rgba(0,0,0,0.42)] backdrop-blur-md"
                : "h-full w-max flex-row justify-center bg-transparent px-2"
          } ${drag ? "pointer-events-none transition-[width,height,border-radius,padding] duration-200 ease-out" : ""} will-change-transform`}
          data-dragging={drag ? "true" : "false"}
          data-settling={settling ? "true" : "false"}
        >
          <button
            type="button"
            aria-label="Move pinned tools"
            title="Drag pinned tools"
            onPointerDown={handlePointerDown}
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

function getMagnetizedTranslation(
  directX: number,
  directY: number,
  target: FavoriteDockPlacement,
  geometry: DragGeometry,
  scale: number,
) {
  const { root, origin, rightInset } = geometry;
  const { side: sideDistance, bottom: bottomDistance } =
    getFavoriteDockSnapDistances(root.width, root.height, rightInset);
  const rightDockEdge = root.width - rightInset;
  const rightEntry = rightDockEdge - sideDistance;
  const currentCenterX = origin.left + origin.width / 2 + directX;
  const currentCenterY = origin.top + origin.height / 2 + directY;
  const localLeft =
    currentCenterX - root.left - (origin.width * scale) / 2;
  const localRight =
    currentCenterX - root.left + (origin.width * scale) / 2;
  const localBottom =
    currentCenterY - root.top + (origin.height * scale) / 2;
  const rawProgress =
    target === "left"
      ? 1 - localLeft / sideDistance
      : target === "right"
        ? (localRight - rightEntry) /
          Math.max(1, rightDockEdge - rightEntry)
        : 1 - (root.height - localBottom) / bottomDistance;
  const progress = Math.min(1, Math.max(0, rawProgress));
  const smoothProgress = progress * progress * (3 - 2 * progress);
  const strength =
    smoothProgress *
    (target === "bottom" ? BOTTOM_MAGNET_STRENGTH : SIDE_MAGNET_STRENGTH);
  const morphOffsetX =
    target === "left"
      ? -((origin.width - SIDE_DOCK_WIDTH) * scale) / 2
      : target === "right"
        ? ((origin.width - SIDE_DOCK_WIDTH) * scale) / 2
        : 0;
  const morphOffsetY =
    target === "bottom"
      ? ((origin.height - BOTTOM_DOCK_HEIGHT) * scale) / 2
      : 0;
  const morphedCenterX = currentCenterX + morphOffsetX;
  const morphedCenterY = currentCenterY + morphOffsetY;
  const targetCenterX =
    target === "left"
      ? root.left + 28
      : target === "right"
        ? root.left + root.width - rightInset - 28
        : root.left + (root.width - rightInset) / 2;
  const targetCenterY =
    target === "bottom"
      ? root.top + root.height - (BOTTOM_DOCK_HEIGHT * scale) / 2
      : root.top + root.height / 2;

  return {
    x: directX + morphOffsetX + (targetCenterX - morphedCenterX) * strength,
    y: directY + morphOffsetY + (targetCenterY - morphedCenterY) * strength,
  };
}

function getRightRailInset(root: Element | null | undefined) {
  if (!root) return 48;
  const styles = window.getComputedStyle(root);
  const notesWidth = Number.parseFloat(
    styles.getPropertyValue("--notes-rail-width"),
  );
  const sidebarWidth = Number.parseFloat(
    styles.getPropertyValue("--pin-sidebar-width"),
  );
  return Math.max(
    Number.isFinite(notesWidth) ? notesWidth : 48,
    Number.isFinite(sidebarWidth) ? sidebarWidth : 0,
  );
}

function FavoriteDockDropZones({
  active,
  visible,
}: {
  active: FavoriteDockPlacement | null;
  visible: boolean;
}) {
  return (
    <div
      data-testid="favorite-tools-drop-zones"
      data-visible={visible ? "true" : "false"}
      className={`pointer-events-none absolute inset-0 z-[74] bg-black/55 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        visible ? "opacity-100" : "opacity-0"
      }`}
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
      className={`absolute flex items-center justify-center overflow-hidden transition-[background-color,box-shadow,opacity] duration-200 ease-out motion-reduce:transition-none ${className} ${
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

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}
