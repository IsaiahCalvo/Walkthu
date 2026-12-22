"use client";

import { CloseIcon } from "@/components/ui/action-icons";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  Check,
  EyeOff,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Settings,
  Trash2,
  X,
} from "lucide";
import { MorphIcon } from "morphicons/react";
import {
  captureFavoriteToolPreset,
  chooseFavoriteDockPlacementForBounds,
  favoriteToolPresetMatches,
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
  isShapeStyleTool,
  styleForTool,
  useStrokeStyles,
} from "./stroke-layer/stroke-style-store";
import {
  ToolSetSortableList,
  ToolSetSortableRow,
} from "./tool-set-sortable-list";
import { useFavoriteReorder } from "./favorite-tools-reorder";
import { pagePxToPt } from "./markup-units";
import { usePhoneWidth } from "./use-phone-width";
import { useToolDockRoom } from "./use-tool-dock-room";
import { registerModalLayer, watchLightPopover } from "@/lib/dismiss-rules";
import { setLaserOn, useLaserOn } from "./laser-switch";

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
  activated: boolean;
  grabOffsetX: number;
  horizontalWidth: number;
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

const DRAG_ACTIVATION_PX = 6;
const SNAP_EXIT_BUFFER_PX = 10;
const DROP_MIN_MS = 240;
const DROP_MAX_MS = 320;
const DROP_DISTANCE_FACTOR = 0.18;
const SIDE_MAGNET_STRENGTH = 0.86;
const BOTTOM_MAGNET_STRENGTH = 0.56;
const BOTTOM_DOCK_HEIGHT = 48;
const DOCK_MORPH_MS = 320;
const DOCK_MORPH_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";
const DRAG_TOP_INSET_PX = 1;
const DRAG_BOTTOM_INSET_PX = 1;
const SIDE_DOCK_WIDTH = 40;

export function FavoriteToolsDock({
  activeTool,
  onToolChange,
  selectedNodeTypeId,
  onNodeTypeChange,
  store: suppliedStore,
}: Props) {
  const store = suppliedStore ?? getFavoriteToolsStore();
  const isPhone = usePhoneWidth();
  const rawState = useFavoriteTools(store);
  const laserOn = useLaserOn();
  // On a phone the pinned bar is the only tool bar, docked at the foot, so it
  // always shows there: the top bar has no room for the show/hide pin, and a
  // bar hidden on a desktop would otherwise leave a phone with no tools.
  const state =
    isPhone && (rawState.placement !== "bottom" || !rawState.visible)
      ? { ...rawState, placement: "bottom" as const, visible: true }
      : rawState;
  const strokeStyles = useStrokeStyles();
  const strokeStore = getStrokeStyleStore();
  const currentPreset = captureFavoriteToolPreset(
    activeTool,
    strokeStyles,
    selectedNodeTypeId,
    "tool-in-use-preview",
  );
  const currentPinned = state.favorites.some((favorite) =>
    favoriteToolPresetMatches(favorite, currentPreset),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [toolSetEditing, setToolSetEditing] = useState(false);
  const [pendingDeleteToolSetId, setPendingDeleteToolSetId] = useState<
    string | null
  >(null);
  const [toolSetActionsId, setToolSetActionsId] = useState<string | null>(null);
  const [renamingToolSetId, setRenamingToolSetId] = useState<string | null>(
    null,
  );
  const [renameDraft, setRenameDraft] = useState("");
  const [drag, setDrag] = useState<DragState | null>(null);
  const [settling, setSettling] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const favoritesListRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [shellEl, setShellEl] = useState<HTMLDivElement | null>(null);
  const setShell = useCallback((el: HTMLDivElement | null) => {
    shellRef.current = el;
    setShellEl(el);
  }, []);
  const controlRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const dropCleanupRef = useRef<(() => void) | null>(null);
  const pointerPositionRef = useRef({ x: 0, y: 0 });
  const dockTranslationRef = useRef({ x: 0, y: 0 });
  const dockBottomAnchorRef = useRef<number | null>(null);
  const dragGeometryRef = useRef<DragGeometry | null>(null);
  const pendingMorphAnchorRef = useRef<{ centerY: number } | null>(null);
  const morphContentAnimationRef = useRef<Animation | null>(null);
  const wasVisibleRef = useRef(state.visible);
  const placementAtPointer = useCallback(
    (x: number, y: number) => {
      const geometry = dragGeometryRef.current;
      const measured =
        geometry?.root ??
        shellRef.current?.parentElement?.getBoundingClientRect();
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

      const scale = getPickupScale(drag.sourcePlacement);
      const centerX =
        geometry.origin.left -
        root.left +
        geometry.origin.width / 2 +
        x -
        drag.startX;
      const centerY =
        geometry.origin.top -
        root.top +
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
        drag.target,
        SNAP_EXIT_BUFFER_PX,
      );
    },
    [drag],
  );

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the menu and still does its job (R1), a press on the bare page only
  // closes it (R2: no stroke, no Node), and Escape closes only the topmost
  // layer (R5). A field or a row menu inside that owns Escape is marked
  // data-own-escape.
  // Only the open menu is a light popover. Edit pinned tools outlives the
  // menu, and while it runs with the menu shut it must not take bare-page
  // presses (R2), or drawing, selecting and placing Nodes would stop until
  // Escape. It joins the stack as an Escape-only layer instead: Escape ends
  // editing and returns focus to the settings control.
  useEffect(() => {
    if (!menuOpen) return undefined;
    return watchLightPopover({
      contains: (target) => Boolean(dockRef.current?.contains(target)),
      close: (_event, reason) => {
        setMenuOpen(false);
        if (reason === "escape") setEditing(false);
        setToolSetEditing(false);
        setPendingDeleteToolSetId(null);
        setToolSetActionsId(null);
        setRenamingToolSetId(null);
        if (reason === "escape") queueMicrotask(() => controlRef.current?.focus());
      },
    });
  }, [menuOpen]);

  useEffect(() => {
    if (!editing || menuOpen) return undefined;
    return registerModalLayer({
      contains: (target) => Boolean(dockRef.current?.contains(target)),
      close: () => {
        setEditing(false);
        queueMicrotask(() => controlRef.current?.focus());
      },
    });
  }, [editing, menuOpen]);

  useEffect(() => {
    if (!toolSetActionsId) return;
    const closeActions = (event: MouseEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target
          .closest("[data-tool-set-actions]")
          ?.getAttribute("data-tool-set-actions") === toolSetActionsId
      ) {
        return;
      }
      setToolSetActionsId(null);
    };
    document.addEventListener("mousedown", closeActions);
    return () => document.removeEventListener("mousedown", closeActions);
  }, [toolSetActionsId]);

  useEffect(() => {
    if (!toolSetActionsId) return;
    const timer = window.setTimeout(() => {
      const root = Array.from(
        document.querySelectorAll<HTMLElement>("[data-tool-set-actions]"),
      ).find(
        (element) =>
          element.getAttribute("data-tool-set-actions") === toolSetActionsId,
      );
      root?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [toolSetActionsId]);

  useEffect(() => {
    if (!menuOpen) return;
    const timer = window.setTimeout(() => {
      const checked = menuRef.current?.querySelector<HTMLElement>(
        '[role="menuitemradio"][aria-checked="true"]',
      );
      const first =
        menuRef.current?.querySelector<HTMLElement>('[role^="menuitem"]');
      (checked ?? first)?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  useEffect(() => {
    const visible = state.visible;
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
  }, [state.visible]);

  const keepGrabPointWithPointer = useCallback(() => {
    if (
      !drag?.activated ||
      drag.target !== "bottom" ||
      drag.sourcePlacement === "bottom"
    ) {
      return;
    }
    const dock = dockRef.current;
    const handle = handleRef.current;
    const geometry = dragGeometryRef.current;
    if (!dock || !handle || !geometry) return;

    const handleBounds = handle.getBoundingClientRect();
    if (handleBounds.width <= 0 || handleBounds.height <= 0) return;
    const desiredHandleCenterX =
      pointerPositionRef.current.x - drag.grabOffsetX;
    const currentHandleCenterX = handleBounds.left + handleBounds.width / 2;
    const dockBounds = dock.getBoundingClientRect();
    const rightEdge =
      geometry.root.left + geometry.root.width - geometry.rightInset;
    const correction = clamp(
      desiredHandleCenterX - currentHandleCenterX,
      geometry.root.left - dockBounds.left,
      rightEdge - dockBounds.right,
    );
    if (Math.abs(correction) <= 0.01) return;

    dockTranslationRef.current.x += correction;
    setVisualDockTranslation(
      dock,
      dockTranslationRef.current.x,
      dockTranslationRef.current.y,
      getPickupScale(drag.sourcePlacement),
    );
  }, [drag]);

  useLayoutEffect(() => {
    keepGrabPointWithPointer();
    const pendingAnchor = pendingMorphAnchorRef.current;
    const content = contentRef.current;
    const handle = handleRef.current;
    if (!pendingAnchor || drag?.target !== "bottom" || !content || !handle) {
      return;
    }

    pendingMorphAnchorRef.current = null;
    morphContentAnimationRef.current?.cancel();
    if (prefersReducedMotion() || typeof content.animate !== "function") return;
    const handleBounds = handle.getBoundingClientRect();
    const offsetY =
      pendingAnchor.centerY - (handleBounds.top + handleBounds.height / 2);
    if (Math.abs(offsetY) <= 0.5) return;
    morphContentAnimationRef.current = content.animate(
      [
        { transform: `translateY(${offsetY}px)` },
        { transform: "translateY(0)" },
      ],
      {
        duration: DOCK_MORPH_MS,
        easing: DOCK_MORPH_EASING,
      },
    );
  }, [drag?.target, keepGrabPointWithPointer]);

  useEffect(() => {
    if (!drag || settling) return;
    const moveDock = (
      x: number,
      y: number,
      target: FavoriteDockPlacement | null,
    ) => {
      pointerPositionRef.current = { x, y };
      const scale = getPickupScale(drag.sourcePlacement);
      const directX = x - drag.startX;
      const directY = y - drag.startY;
      const geometry = dragGeometryRef.current;
      const magnetic =
        target &&
        geometry &&
        geometry.origin.width > 0 &&
        geometry.origin.height > 0
          ? getMagnetizedTranslation(directX, directY, target, geometry, scale)
          : { x: directX, y: directY, bottomAnchor: null };
      const dock = dockRef.current;
      if (dock) {
        if (!drag.activated) {
          dock.style.transition = prefersReducedMotion()
            ? "none"
            : `width ${DOCK_MORPH_MS}ms ${DOCK_MORPH_EASING}, height ${DOCK_MORPH_MS}ms ${DOCK_MORPH_EASING}, border-radius ${DOCK_MORPH_MS}ms ${DOCK_MORPH_EASING}, padding ${DOCK_MORPH_MS}ms ${DOCK_MORPH_EASING}, translate ${DOCK_MORPH_MS}ms ${DOCK_MORPH_EASING}, scale 110ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
          dock.style.scale = String(scale);
        }
        const bottomMorphOffset =
          target === "bottom" && drag.sourcePlacement !== "bottom" && geometry
            ? Math.max(
                0,
                ((geometry.origin.height - BOTTOM_DOCK_HEIGHT) * scale) / 2,
              )
            : 0;
        dock.style.translate = `0 ${bottomMorphOffset}px`;
        let boundedY = magnetic.y;
        if (geometry) {
          const currentBounds = dock.getBoundingClientRect();
          const baseTop = currentBounds.top - dockTranslationRef.current.y;
          const baseBottom =
            currentBounds.bottom - dockTranslationRef.current.y;
          const rootTop = geometry.root.top + DRAG_TOP_INSET_PX;
          const rootBottom =
            geometry.root.top + geometry.root.height - DRAG_BOTTOM_INSET_PX;
          const bottomAnchor =
            magnetic.bottomAnchor === null
              ? null
              : Math.min(magnetic.bottomAnchor, rootBottom);
          dockBottomAnchorRef.current = bottomAnchor;
          const bottomBoundedY =
            bottomAnchor === null
              ? Math.min(boundedY, rootBottom - baseBottom)
              : bottomAnchor - baseBottom;
          boundedY = Math.max(bottomBoundedY, rootTop - baseTop);
        }
        setVisualDockTranslation(dock, magnetic.x, boundedY, scale);
        dockTranslationRef.current.x = magnetic.x;
        dockTranslationRef.current.y = boundedY;
      }
    };
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      const moved = Math.hypot(
        event.clientX - drag.startX,
        event.clientY - drag.startY,
      );
      const activated = drag.activated || moved >= DRAG_ACTIVATION_PX;
      if (!activated) return;
      const target = placementAtPointer(event.clientX, event.clientY);
      if (target !== drag.target) {
        if (target === "bottom" && drag.sourcePlacement !== "bottom") {
          const handleBounds = handleRef.current?.getBoundingClientRect();
          if (handleBounds) {
            pendingMorphAnchorRef.current = {
              centerY:
                handleBounds.top +
                handleBounds.height / 2 +
                event.clientY -
                pointerPositionRef.current.y,
            };
          }
        } else {
          pendingMorphAnchorRef.current = null;
          morphContentAnimationRef.current?.cancel();
          morphContentAnimationRef.current = null;
        }
      }
      moveDock(event.clientX, event.clientY, target);
      setDrag((current) =>
        current && (!current.activated || current.target !== target)
          ? { ...current, activated: true, target }
          : current,
      );
    };
    const settle = (x: number, y: number, allowDrop: boolean) => {
      const dock = dockRef.current;
      const moved = Math.hypot(x - drag.startX, y - drag.startY);
      if (!drag.activated && moved < DRAG_ACTIVATION_PX) {
        dock?.style.removeProperty("scale");
        dock?.style.removeProperty("transition");
        dock?.style.removeProperty("transform");
        dock?.style.removeProperty("transform-origin");
        dock?.style.removeProperty("translate");
        dockTranslationRef.current.x = 0;
        dockTranslationRef.current.y = 0;
        dockBottomAnchorRef.current = null;
        dragGeometryRef.current = null;
        setDrag(null);
        return;
      }
      const target =
        allowDrop && moved >= DRAG_ACTIVATION_PX
          ? placementAtPointer(x, y)
          : null;
      if (!dock) {
        if (target) store.setPlacement(target);
        dragGeometryRef.current = null;
        setDrag(null);
        return;
      }

      moveDock(x, y, target);
      keepGrabPointWithPointer();
      const from = dock.getBoundingClientRect();
      const fromHandle = handleRef.current?.getBoundingClientRect();
      dock.style.transition = "none";
      dock.style.transform = "none";
      dock.style.translate = "none";
      dock.style.scale = "1";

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
        dock.style.removeProperty("transition");
        dock.style.removeProperty("transform");
        dock.style.removeProperty("transform-origin");
        dock.style.removeProperty("translate");
        dock.style.removeProperty("scale");
        dockTranslationRef.current.x = 0;
        dockTranslationRef.current.y = 0;
        dockBottomAnchorRef.current = null;
        dragGeometryRef.current = null;
        setDrag(null);
        setSettling(false);
        return;
      }

      const rootBounds = dragGeometryRef.current?.root;
      const rawFromCenterX = from.left + from.width / 2;
      const rawFromCenterY = from.top + from.height / 2;
      const fromCenterX = rootBounds
        ? clamp(
            rawFromCenterX,
            rootBounds.left + to.width / 2,
            rootBounds.left + rootBounds.width - to.width / 2,
          )
        : rawFromCenterX;
      const fromCenterY = rootBounds
        ? clamp(
            rawFromCenterY,
            rootBounds.top + to.height / 2,
            rootBounds.top + rootBounds.height - to.height / 2,
          )
        : rawFromCenterY;
      const toCenterX = to.left + to.width / 2;
      const toCenterY = to.top + to.height / 2;
      const widthScale = from.width / to.width;
      const heightScale = from.height / to.height;
      const settleScale =
        Math.abs(widthScale - heightScale) <= 0.03
          ? (widthScale + heightScale) / 2
          : 1;
      const settleY =
        target === "bottom" && rootBounds
          ? clamp(
              from.bottom,
              rootBounds.top + to.height,
              rootBounds.top + rootBounds.height,
            ) - to.bottom
          : fromCenterY - toCenterY;
      dock.style.transformOrigin = "center";
      dock.style.scale = String(settleScale);
      dock.style.transform = `translate3d(${(fromCenterX - toCenterX) / settleScale}px, ${settleY / settleScale}px, 0)`;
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
        dock.style.removeProperty("translate");
        dock.style.removeProperty("scale");
        dockTranslationRef.current.x = 0;
        dockTranslationRef.current.y = 0;
        dockBottomAnchorRef.current = null;
        morphContentAnimationRef.current?.cancel();
        morphContentAnimationRef.current = null;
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
      const dropDuration = getDropAnimationDuration(from, to);
      const content = contentRef.current;
      morphContentAnimationRef.current?.cancel();
      morphContentAnimationRef.current = null;
      const settledHandle = handleRef.current?.getBoundingClientRect();
      if (
        content &&
        fromHandle &&
        settledHandle &&
        typeof content.animate === "function"
      ) {
        const offsetX =
          (fromHandle.left +
            fromHandle.width / 2 -
            (settledHandle.left + settledHandle.width / 2)) /
          settleScale;
        const offsetY =
          (fromHandle.top +
            fromHandle.height / 2 -
            (settledHandle.top + settledHandle.height / 2)) /
          settleScale;
        if (Math.hypot(offsetX, offsetY) > 0.5) {
          morphContentAnimationRef.current = content.animate(
            [
              { transform: `translate(${offsetX}px, ${offsetY}px)` },
              { transform: "translate(0, 0)" },
            ],
            {
              duration: dropDuration,
              easing: "cubic-bezier(0.25, 0.55, 0.35, 1)",
            },
          );
        }
      }
      frame = window.requestAnimationFrame(() => {
        dock.style.transition = `transform ${dropDuration}ms cubic-bezier(0.25, 0.55, 0.35, 1), scale ${dropDuration}ms cubic-bezier(0.25, 0.55, 0.35, 1)`;
        dock.style.transform = "translate3d(0, 0, 0)";
        dock.style.scale = "1";
      });
      timer = window.setTimeout(complete, dropDuration + 80);
      dropCleanupRef.current = complete;
    };
    const finish = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      const target = placementAtPointer(event.clientX, event.clientY);
      const dock = dockRef.current;
      if (
        target === "bottom" &&
        drag.sourcePlacement !== "bottom" &&
        dock &&
        typeof dock.getAnimations === "function" &&
        dock.getAnimations().some((animation) => {
          const transition = animation as CSSTransition;
          return (
            transition.transitionProperty === "height" &&
            transition.playState === "running"
          );
        })
      ) {
        const scale = getPickupScale(drag.sourcePlacement);
        const bounds = dock.getBoundingClientRect();
        const expectedWidth = drag.horizontalWidth * scale;
        const expectedHeight = BOTTOM_DOCK_HEIGHT * scale;
        if (
          Math.abs(bounds.width - expectedWidth) > 1 ||
          Math.abs(bounds.height - expectedHeight) > 1
        ) {
          let completed = false;
          let timer = 0;
          const cleanup = () => {
            dock.removeEventListener("transitionend", onMorphEnd);
            window.clearTimeout(timer);
            if (dropCleanupRef.current === cleanup) {
              dropCleanupRef.current = null;
            }
          };
          const complete = () => {
            if (completed) return;
            completed = true;
            cleanup();
            settle(event.clientX, event.clientY, true);
          };
          const onMorphEnd = (transitionEvent: TransitionEvent) => {
            if (
              transitionEvent.target === dock &&
              transitionEvent.propertyName === "height"
            ) {
              complete();
            }
          };
          dock.addEventListener("transitionend", onMorphEnd);
          timer = window.setTimeout(complete, DOCK_MORPH_MS + 50);
          dropCleanupRef.current = cleanup;
          return;
        }
      }
      settle(event.clientX, event.clientY, true);
    };
    const cancel = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== drag.pointerId) return;
      settle(pointerPositionRef.current.x, pointerPositionRef.current.y, false);
    };
    let boundsGuardFrame = 0;
    const guardDockBounds = () => {
      const dock = dockRef.current;
      const geometry = dragGeometryRef.current;
      if (dock && geometry && drag.activated) {
        keepGrabPointWithPointer();
        const rootTop = geometry.root.top + DRAG_TOP_INSET_PX;
        const rootBottom =
          geometry.root.top + geometry.root.height - DRAG_BOTTOM_INSET_PX;
        const currentBounds = dock.getBoundingClientRect();
        const currentBottom = currentBounds.bottom;
        const desiredBottom = Math.min(
          dockBottomAnchorRef.current ?? currentBottom,
          rootBottom,
        );
        const correction =
          currentBounds.top < rootTop
            ? rootTop - currentBounds.top
            : desiredBottom - currentBottom;
        if (Math.abs(correction) > 0.01) {
          dockTranslationRef.current.y += correction;
          setVisualDockTranslation(
            dock,
            dockTranslationRef.current.x,
            dockTranslationRef.current.y,
            getPickupScale(drag.sourcePlacement),
          );
        }
      }
      boundsGuardFrame = window.requestAnimationFrame(guardDockBounds);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    boundsGuardFrame = window.requestAnimationFrame(guardDockBounds);
    return () => {
      window.cancelAnimationFrame(boundsGuardFrame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [drag, keepGrabPointWithPointer, placementAtPointer, settling, store]);

  useEffect(() => {
    return () => {
      dropCleanupRef.current?.();
      morphContentAnimationRef.current?.cancel();
    };
  }, []);

  const reorder = useFavoriteReorder({
    listRef: favoritesListRef,
    vertical: state.placement !== "bottom",
    disabled: editing || Boolean(drag?.activated),
    ids: state.favorites.map((favorite) => favorite.id),
    move: store.moveFavorite,
  });

  // At rest a side dock is as tall as its pins, as Survey's is. While it is
  // carried or settling it keeps a fixed column (h-72) for the drag morph,
  // so when that ends its height eases to the pins instead of jumping.
  const dockHeightRef = useRef<{ tall: boolean; height: number }>({ tall: false, height: 0 });
  const sideColumnTall =
    (drag?.activated ? (drag.target ?? state.placement) : state.placement) !== "bottom" &&
    (Boolean(drag?.activated) || settling);
  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const height = dock.offsetHeight;
    const before = dockHeightRef.current;
    dockHeightRef.current = { tall: sideColumnTall, height };
    if (!before.tall || sideColumnTall || state.placement === "bottom") return;
    if (prefersReducedMotion() || typeof dock.animate !== "function") return;
    if (Math.abs(before.height - height) < 1) return;
    dock.animate([{ height: `${before.height}px` }, { height: `${height}px` }], {
      duration: 200,
      easing: "cubic-bezier(0.33, 1, 0.68, 1)",
    });
  });

  // At the foot the bar takes its own band, so the plan never sits under it
  // (#1098). Hidden, the shell unmounts and the room goes with it.
  useToolDockRoom(shellEl, state.visible && state.placement === "bottom");

  if (!state.visible) return null;

  const dragActive = Boolean(drag?.activated && !settling);
  const previewPlacement = drag?.activated
    ? (drag.target ?? state.placement)
    : state.placement;
  const vertical = previewPlacement !== "bottom";
  const collapseTowardBottom =
    dragActive &&
    previewPlacement === "bottom" &&
    drag?.sourcePlacement !== "bottom";
  const shellClass =
    state.placement === "left"
      ? "pointer-events-none absolute bottom-3 left-2 top-3 z-[75] flex items-center"
      : state.placement === "right"
        ? "pointer-events-none absolute bottom-3 right-[calc(var(--notes-rail-width,48px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px)+0.5rem)] top-3 z-[75] flex items-center"
        : // The bar's fill runs on past its right end, under the side
          // panels (never seen at rest), so a panel taking the bar's room
          // at once leaves no gap while it slides over (lib/panel-glide.ts).
          "pointer-events-none absolute bottom-0 left-0 right-[calc(var(--notes-rail-width,48px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px))] z-[75] flex h-[49px] items-center border-t border-[var(--border-1)] bg-[var(--bg-chrome)] shadow-[0_-8px_24px_rgba(0,0,0,0.2)] after:pointer-events-none after:absolute after:-top-px after:bottom-0 after:left-full after:w-screen after:border-t after:border-[var(--border-1)] after:bg-[var(--bg-chrome)] after:shadow-[0_-8px_24px_rgba(0,0,0,0.2)]";

  const applyFavorite = (favorite: FavoriteToolPreset) => {
    // The tool under the laser may be this very one, so no tool change would
    // put the laser down.
    setLaserOn(false);
    if (favorite.strokeStyle) {
      if (favorite.tool === "highlighter") {
        strokeStore.setHighlighterStyle(favorite.strokeStyle);
      } else if (favorite.tool === "text" || favorite.tool === "callout") {
        strokeStore.setToolStyle(favorite.tool, favorite.strokeStyle);
      } else {
        strokeStore.setToolStyle(favorite.tool, favorite.strokeStyle);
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
    dockTranslationRef.current.x = 0;
    dockTranslationRef.current.y = 0;
    dockBottomAnchorRef.current = null;
    dockRef.current?.style.removeProperty("translate");
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic test events cannot claim pointer capture.
    }
    setMenuOpen(false);
    pointerPositionRef.current = { x: event.clientX, y: event.clientY };
    const handleBounds = event.currentTarget.getBoundingClientRect();
    let horizontalWidth = 92 + state.favorites.length * 34;
    if (dockRef.current) {
      const root = shellRef.current?.parentElement?.getBoundingClientRect();
      const origin = dockRef.current.getBoundingClientRect();
      const rootBounds =
        root && root.width > 0 && root.height > 0
          ? root
          : {
              left: 0,
              top: 0,
              width: window.innerWidth,
              height: window.innerHeight,
            };
      horizontalWidth = Math.min(
        horizontalWidth,
        rootBounds.width * 0.6 + 92,
        652,
        rootBounds.width,
      );
      dragGeometryRef.current = {
        root: rootBounds,
        origin,
        rightInset: getRightRailInset(shellRef.current?.parentElement),
      };
      dockRef.current.style.transformOrigin = "center";
    }
    setDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      target: null,
      sourcePlacement: state.placement,
      activated: false,
      grabOffsetX: event.clientX - (handleBounds.left + handleBounds.width / 2),
      horizontalWidth,
    });
  };

  const handleDockKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const placement =
      event.key === "ArrowLeft"
        ? "left"
        : event.key === "ArrowRight"
          ? "right"
          : event.key === "ArrowDown"
            ? "bottom"
            : null;
    if (!placement) return;
    event.preventDefault();
    closeControl();
    store.setPlacement(placement);
  };

  const closeControl = () => {
    setMenuOpen(false);
    setEditing(false);
    setToolSetEditing(false);
    setPendingDeleteToolSetId(null);
    setToolSetActionsId(null);
    setRenamingToolSetId(null);
  };

  const closeMenuAndFocusTrigger = () => {
    setMenuOpen(false);
    setToolSetEditing(false);
    setPendingDeleteToolSetId(null);
    setToolSetActionsId(null);
    setRenamingToolSetId(null);
    queueMicrotask(() => controlRef.current?.focus());
  };

  const finishRenamingToolSet = () => {
    if (renamingToolSetId) {
      store.renameToolSet(renamingToolSetId, renameDraft);
    }
    setRenamingToolSetId(null);
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]'),
    );
    if (items.length === 0) return;
    const currentIndex = Math.max(
      0,
      items.indexOf(document.activeElement as HTMLElement),
    );
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown")
      nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    } else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      closeMenuAndFocusTrigger();
      return;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    items[nextIndex]?.focus();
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
        active={dragActive ? (drag?.target ?? null) : null}
        visible={dragActive}
      />
      <div
        ref={setShell}
        className={`${shellClass} ${state.placement === "bottom" ? "justify-center" : ""}`}
        data-favorite-dock-shell={state.placement}
        // Along the bottom it is bottom chrome: toasts stand clear of it.
        data-toast-bottom-chrome={state.placement === "bottom" ? "" : undefined}
        // A side panel opening or closing moves the dock in one glide,
        // never by animating its edge (lib/panel-glide.ts).
        data-panel-glide="move"
      >
        <div
          ref={dockRef}
          data-testid="favorite-tools-dock"
          data-placement={state.placement}
          // On a phone the bar lies over the page: a selection's quick bar
          // keeps clear of it (lib/keep-on-screen.ts occludedViewerBounds).
          data-viewer-occluder={isPhone ? "" : undefined}
          data-preview-placement={previewPlacement}
          style={
            dragActive && !vertical
              ? { width: drag?.horizontalWidth }
              : undefined
          }
          className={`pointer-events-auto relative flex ${collapseTowardBottom ? "items-end" : "items-center"} ${
            vertical
              ? `${sideColumnTall ? "h-72" : "h-auto"} w-10 phone:w-12 pointer-coarse:w-12 flex-col rounded-md border border-[var(--border-1)] bg-[color-mix(in_srgb,var(--bg-elev-1)_96%,transparent)] p-0.5 shadow-[var(--shadow-float)] backdrop-blur-md ${dragActive && state.placement === "bottom" ? "" : "max-h-full"}`
              : dragActive
                ? "h-12 w-max flex-row justify-center rounded-md border border-[var(--border-1)] bg-[color-mix(in_srgb,var(--bg-elev-1)_97%,transparent)] px-2 shadow-[var(--shadow-float)] backdrop-blur-md"
                : "h-full w-max flex-row justify-center bg-transparent px-2"
          } ${dragActive ? "pointer-events-none overflow-hidden" : ""} max-w-full min-w-0 will-change-transform`}
          data-dragging={dragActive ? "true" : "false"}
          data-settling={settling ? "true" : "false"}
        >
          <div
            ref={contentRef}
            data-testid="favorite-tools-dock-content"
            data-panel-glide="move"
            className={`flex items-center ${
              vertical
                ? "h-full w-full flex-col"
                : "h-[46px] w-max max-w-full flex-row justify-center"
            }`}
          >
            {/* Tab follows the screen (#953): Settings, the pins, +, then
                Move, the same order the order-N classes draw them in. */}
            <button
              ref={controlRef}
              type="button"
              aria-label={
                menuOpen ? "Close tool set settings" : "Open tool set settings"
              }
              aria-expanded={menuOpen}
              data-tip="Tool set settings"
              data-control-state={menuOpen ? "open" : "closed"}
              onClick={() => {
                if (menuOpen) closeControl();
                else setMenuOpen(true);
              }}
              className={`order-1 flex items-center justify-center rounded transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${
                menuOpen || editing
                  ? "bg-[var(--bg-elev-2)] text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              } ${vertical ? "h-8 w-8" : "h-9 w-8"} phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11`}
            >
              <MorphIcon
                icon={Settings}
                size={16}
                strokeWidth={1.5}
                reducedMotion="user"
              />
            </button>

            <span
              className={
                vertical
                  ? "order-2 mx-1 mb-1 h-px w-7 bg-[var(--border-1)]"
                  : "order-2 mx-1 h-8 w-px bg-[var(--border-1)]"
              }
            />

            <div
              ref={favoritesListRef}
              className={`flex items-center gap-0.5 ${
                vertical
                  ? "order-3 min-h-0 flex-1 flex-col overflow-y-auto"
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
                  !laserOn &&
                  activeTool === favorite.tool &&
                  favoriteMatchesCurrent(
                    favorite,
                    strokeStyles,
                    selectedNodeTypeId,
                  );
                return (
                  <div
                    key={favorite.id}
                    data-favorite-slot={favorite.id}
                    className="relative shrink-0 [-webkit-touch-callout:none]"
                  >
                    <FavoriteDockTooltip
                      label={favoriteTooltipLabel(favorite)}
                      disabled={dragActive}
                    >
                      <button
                        type="button"
                        aria-label={favoriteAccessibleLabel(favorite)}
                        aria-pressed={active}
                        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                        onPointerDown={(event) =>
                          reorder.onPointerDown(event, favorite.id)
                        }
                        onKeyDown={(event) =>
                          reorder.onKeyDown(event, favorite.id)
                        }
                        onContextMenu={(event) => {
                          // A finger's long press lifts the tool to drag it;
                          // Android also calls that a right-click.
                          if (reorder.isDragging()) event.preventDefault();
                        }}
                        onClick={() => {
                          if (reorder.shouldSuppressClick()) return;
                          applyFavorite(favorite);
                        }}
                        className="relative flex h-8 w-8 phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--accent-bg)] aria-pressed:text-[var(--accent)]"
                      >
                        <FavoriteToolFace favorite={favorite} tool={tool} showWidth={!editing} />
                      </button>
                    </FavoriteDockTooltip>
                    {editing ? (
                      <button
                        type="button"
                        aria-label={`Remove pinned ${favorite.label}`}
                        data-tip={`Remove ${favorite.label}`}
                        onClick={() => removeFavorite(favorite)}
                        className="absolute right-0 top-0 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border-1)] bg-[var(--bg-chrome)] text-[10px] leading-none text-[var(--text-secondary)] shadow"
                      >
                        <CloseIcon size={9} />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Survey's + at the end of the pins: pin the tool in use. */}
            <FavoriteDockTooltip
              label={currentPinned ? "The tool in use is pinned" : "Pin the tool in use"}
              disabled={dragActive}
              className="order-3 shrink-0"
            >
              <button
                type="button"
                data-testid="pin-tool-in-use"
                aria-label={currentPinned ? "The tool in use is pinned" : "Pin the tool in use"}
                disabled={currentPinned}
                onClick={() =>
                  store.addFavorite(
                    captureFavoriteToolPreset(activeTool, strokeStyles, selectedNodeTypeId),
                  )
                }
                className="flex h-8 w-8 phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:text-[var(--text-off)] disabled:hover:bg-transparent"
              >
                <MorphIcon icon={Plus} size={16} strokeWidth={1.5} reducedMotion="user" />
              </button>
            </FavoriteDockTooltip>

            <span
              className={
                vertical
                  ? "order-4 mx-1 mt-1 h-px w-7 bg-[var(--border-1)]"
                  : "order-4 mx-1 h-8 w-px bg-[var(--border-1)]"
              }
            />

            <button
              ref={handleRef}
              type="button"
              aria-label="Move pinned tools"
              aria-keyshortcuts="ArrowLeft ArrowRight ArrowDown"
              data-tip="Drag pinned tools, or use arrow keys"
              onPointerDown={handlePointerDown}
              onKeyDown={handleDockKeyDown}
              className={`flex touch-none cursor-grab items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] active:cursor-grabbing ${
                vertical ? "order-5 h-8 w-8" : "order-5 h-9 w-7"
              } phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11`}
            >
              <GripIcon vertical={vertical} />
            </button>

            {menuOpen ? (
              <div
                ref={menuRef}
                role="menu"
                aria-label="Tool set settings"
                onKeyDown={handleMenuKeyDown}
                className={`absolute z-10 w-56 rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-2)] p-1.5 shadow-xl ${menuPositionClass(
                  state.placement,
                )}`}
              >
                <div className="flex h-8 items-center gap-1 px-1">
                  <span className="mr-auto text-[11px] font-semibold text-[var(--text-primary)]">
                    Tool sets
                  </span>
                  <IconMenuButton
                    label={
                      toolSetEditing
                        ? "Done editing tool sets"
                        : "Edit tool sets"
                    }
                    icon={Pencil}
                    checked={toolSetEditing}
                    onClick={() => {
                      setToolSetEditing((value) => !value);
                      setPendingDeleteToolSetId(null);
                      setToolSetActionsId(null);
                      setRenamingToolSetId(null);
                    }}
                  />
                  <IconMenuButton
                    label="Create blank tool set"
                    icon={Plus}
                    onClick={() => store.createToolSet()}
                    disabled={state.toolSets.length >= 8}
                  />
                </div>

                <p id="tool-set-reorder-instructions" className="sr-only">
                  Press Space to pick up a tool set, use Up or Down to move it,
                  then press Space again to drop it.
                </p>

                <div className="mb-1 rounded bg-[var(--bg-elev-1)] p-0.5">
                  {toolSetEditing ? (
                    <ToolSetSortableList
                      ids={state.toolSets.map((toolSet) => toolSet.id)}
                      onReorder={store.reorderToolSet}
                    >
                      {state.toolSets.map((toolSet) => (
                        <ToolSetSortableRow key={toolSet.id} id={toolSet.id}>
                          {({ dragHandleProps }) =>
                            pendingDeleteToolSetId === toolSet.id ? (
                              <div
                                role="group"
                                aria-label={`Confirm delete ${toolSet.name}`}
                                className="my-px flex h-8 items-center gap-1 rounded-[5px] border border-[color-mix(in_srgb,var(--destructive)_48%,transparent)] bg-[var(--destructive-bg)] px-1.5"
                              >
                                <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--text-primary)]">
                                  Delete {toolSet.name}?
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Cancel deleting ${toolSet.name}`}
                                  data-tip="Cancel"
                                  onClick={() =>
                                    setPendingDeleteToolSetId(null)
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
                                >
                                  <MorphIcon
                                    icon={X}
                                    size={13}
                                    strokeWidth={1.7}
                                  />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Confirm delete ${toolSet.name}`}
                                  data-tip="Delete"
                                  onClick={() => {
                                    store.deleteToolSet(toolSet.id);
                                    setPendingDeleteToolSetId(null);
                                    setToolSetActionsId(null);
                                  }}
                                  className="flex h-6 w-6 items-center justify-center rounded bg-[var(--danger-fill)] text-[var(--on-destructive)]"
                                >
                                  <MorphIcon
                                    icon={Check}
                                    size={13}
                                    strokeWidth={1.8}
                                  />
                                </button>
                              </div>
                            ) : renamingToolSetId === toolSet.id ? (
                              <input
                                autoFocus
                                aria-label="Tool set name"
                                data-own-escape=""
                                value={renameDraft}
                                maxLength={32}
                                onChange={(event) =>
                                  setRenameDraft(event.target.value)
                                }
                                onBlur={finishRenamingToolSet}
                                onKeyDown={(event) => {
                                  event.stopPropagation();
                                  if (event.key === "Enter")
                                    finishRenamingToolSet();
                                  if (event.key === "Escape") {
                                    setRenamingToolSetId(null);
                                  }
                                }}
                                className="my-px h-8 w-full rounded-[5px] border border-[var(--accent)] bg-[var(--bg-chrome)] px-2 text-[13px] text-[var(--text-primary)] outline-none"
                              />
                            ) : (
                              <div
                                className={`my-px flex h-8 items-center gap-1 rounded-[5px] border px-1 transition-[background-color,border-color,box-shadow] duration-[var(--motion-state)] ease-[var(--ease-state)] ${
                                  state.activeToolSetId === toolSet.id
                                    ? "border-[var(--border-2)] bg-[var(--bg-elev-3)]"
                                    : "border-[var(--border-1)] bg-[var(--bg-chrome)]"
                                }`}
                              >
                                <button
                                  type="button"
                                  {...dragHandleProps}
                                  aria-label={`Reorder ${toolSet.name}`}
                                  aria-describedby="tool-set-reorder-instructions"
                                  data-tip="Drag to reorder"
                                  className="flex h-7 w-5 shrink-0 touch-none cursor-grab items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] active:cursor-grabbing"
                                >
                                  <ToolSetGripIcon />
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  aria-label={`Rename ${toolSet.name}`}
                                  onClick={() => {
                                    setRenameDraft(toolSet.name);
                                    setRenamingToolSetId(toolSet.id);
                                  }}
                                  className="min-w-0 flex-1 truncate rounded px-1 py-1 text-left text-[13px] leading-4 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  {toolSet.name}
                                </button>
                                <div
                                  className="relative shrink-0"
                                  data-tool-set-actions={toolSet.id}
                                >
                                  <button
                                    type="button"
                                    aria-label={`More actions for ${toolSet.name}`}
                                    aria-haspopup="menu"
                                    aria-expanded={
                                      toolSetActionsId === toolSet.id
                                    }
                                    data-tip="Tool set actions"
                                    onClick={() =>
                                      setToolSetActionsId((current) =>
                                        current === toolSet.id
                                          ? null
                                          : toolSet.id,
                                      )
                                    }
                                    className={`flex h-7 w-7 phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded transition-colors ${
                                      toolSetActionsId === toolSet.id
                                        ? "bg-[var(--bg-elev-3)] text-[var(--accent)]"
                                        : "text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
                                    }`}
                                  >
                                    <EllipsisIcon />
                                  </button>
                                  {toolSetActionsId === toolSet.id ? (
                                    <div
                                      role="menu"
                                      aria-label={`Actions for ${toolSet.name}`}
                                      data-own-escape=""
                                      onKeyDown={(event) => {
                                        if (event.key !== "Escape") return;
                                        event.preventDefault();
                                        event.stopPropagation();
                                        const trigger =
                                          event.currentTarget
                                            .previousElementSibling;
                                        setToolSetActionsId(null);
                                        queueMicrotask(() => {
                                          if (trigger instanceof HTMLElement)
                                            trigger.focus();
                                        });
                                      }}
                                      className={`absolute top-0 z-30 w-32 rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-2)] p-1 shadow-xl ${
                                        state.placement === "right"
                                          ? "right-full mr-1"
                                          : "left-full ml-1"
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        role="menuitem"
                                        disabled={state.toolSets.length >= 8}
                                        onClick={() => {
                                          store.duplicateToolSet(toolSet.id);
                                          setToolSetActionsId(null);
                                        }}
                                        className="menu-row flex h-7 w-full items-center rounded text-left text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-3)] enabled:hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                                      >
                                        <DuplicateToolSetIcon />
                                        Duplicate
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        disabled={state.toolSets.length <= 1}
                                        onClick={() => {
                                          setPendingDeleteToolSetId(toolSet.id);
                                          setToolSetActionsId(null);
                                        }}
                                        className="menu-row flex h-7 w-full items-center rounded text-left text-[var(--destructive)] hover:bg-[var(--destructive-bg)] disabled:cursor-not-allowed disabled:opacity-35"
                                      >
                                        <MorphIcon
                                          icon={Trash2}
                                          size={13}
                                          strokeWidth={1.6}
                                        />
                                        Delete
                                      </button>
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            )
                          }
                        </ToolSetSortableRow>
                      ))}
                    </ToolSetSortableList>
                  ) : (
                    state.toolSets.map((toolSet) => (
                      <button
                        key={toolSet.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={state.activeToolSetId === toolSet.id}
                        onClick={() => store.setActiveToolSet(toolSet.id)}
                        // menuitemradio sits outside the shared state rule in
                        // globals.css, so it carries its own hover and press;
                        // the chosen set takes the one selected fill.
                        className={`menu-row flex h-7 w-full items-center rounded text-left transition-colors phone:h-11 pointer-coarse:h-11 ${
                          state.activeToolSetId === toolSet.id
                            ? "cursor-default bg-[var(--bg-elev-3)] text-[var(--text-primary)]"
                            : "cursor-pointer text-[var(--text-secondary)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)] active:bg-[var(--state-pressed)] active:transition-none"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {toolSet.name}
                        </span>
                        {state.activeToolSetId === toolSet.id ? (
                          <MorphIcon
                            icon={Check}
                            size={13}
                            strokeWidth={1.75}
                            reducedMotion="user"
                          />
                        ) : null}
                      </button>
                    ))
                  )}
                </div>

                {isPhone ? (
                  // A phone docks the bar at the foot and always shows it,
                  // so docking and hiding have no job there. Editing keeps a
                  // named row: icon-only buttons say nothing under a finger.
                  <div className="border-t border-[var(--border-1)] pt-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      aria-pressed={editing || undefined}
                      onClick={() => {
                        setEditing((value) => !value);
                        closeMenuAndFocusTrigger();
                      }}
                      className={`flex min-h-[44px] w-full items-center gap-[10px] rounded px-[10px] text-left text-[13px] leading-4 transition-colors hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)] active:transition-none ${
                        editing ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      <MorphIcon icon={Pencil} size={14} strokeWidth={1.6} reducedMotion="user" />
                      {editing ? "Done editing pinned tools" : "Edit pinned tools"}
                    </button>
                  </div>
                ) : (
                <div className="flex items-center gap-0.5 border-t border-[var(--border-1)] pt-1.5">
                  {(
                    [
                      ["left", PanelLeft],
                      ["bottom", PanelBottom],
                      ["right", PanelRight],
                    ] as const
                  ).map(([placement, icon]) => (
                    <IconMenuButton
                      key={placement}
                      label={`Dock ${placement}`}
                      icon={icon}
                      checked={state.placement === placement}
                      role="menuitemradio"
                      onClick={() => {
                        store.setPlacement(placement);
                        closeMenuAndFocusTrigger();
                      }}
                    />
                  ))}
                  <span className="mx-0.5 h-5 w-px bg-[var(--border-1)]" />
                  <IconMenuButton
                    label={
                      editing
                        ? "Done editing pinned tools"
                        : "Edit pinned tools"
                    }
                    icon={Pencil}
                    checked={editing}
                    onClick={() => {
                      setEditing((value) => !value);
                      closeMenuAndFocusTrigger();
                    }}
                  />
                  <IconMenuButton
                    label="Hide pinned tools"
                    icon={EyeOff}
                    onClick={() => {
                      store.setVisible(false);
                      closeMenuAndFocusTrigger();
                    }}
                  />
                </div>
                )}
              </div>
            ) : null}
          </div>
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
  const localLeft = currentCenterX - root.left - (origin.width * scale) / 2;
  const localRight = currentCenterX - root.left + (origin.width * scale) / 2;
  const localBottom = currentCenterY - root.top + (origin.height * scale) / 2;
  const rawProgress =
    target === "left"
      ? 1 - localLeft / sideDistance
      : target === "right"
        ? (localRight - rightEntry) / Math.max(1, rightDockEdge - rightEntry)
        : 1 - (root.height - localBottom) / bottomDistance;
  const progress = Math.min(1, Math.max(0, rawProgress));
  const smoothProgress = progress * progress * (3 - 2 * progress);
  const strength =
    smoothProgress *
    (target === "bottom" ? BOTTOM_MAGNET_STRENGTH : SIDE_MAGNET_STRENGTH);
  const bottomApproach = clamp(
    (localBottom - (root.height - bottomDistance * 2)) / bottomDistance,
    0,
    1,
  );
  const smoothBottomApproach =
    bottomApproach * bottomApproach * (3 - 2 * bottomApproach);
  const approachStrength = strength * (1 - smoothBottomApproach);
  const verticalStrength = target === "bottom" ? strength : approachStrength;
  const morphOffsetX =
    target === "left"
      ? (-((origin.width - SIDE_DOCK_WIDTH) * scale) / 2) * smoothProgress
      : target === "right"
        ? (((origin.width - SIDE_DOCK_WIDTH) * scale) / 2) * smoothProgress
        : 0;
  const morphedCenterX = currentCenterX + morphOffsetX;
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
  const directBottom = currentCenterY + (origin.height * scale) / 2;
  const bottomAnchor =
    target === "bottom"
      ? directBottom + (root.top + root.height - directBottom) * strength
      : null;

  return {
    x:
      target === "bottom"
        ? directX
        : directX +
          morphOffsetX +
          (targetCenterX - morphedCenterX) * approachStrength,
    y: directY + (targetCenterY - currentCenterY) * verticalStrength,
    bottomAnchor,
  };
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function setVisualDockTranslation(
  dock: HTMLElement,
  x: number,
  y: number,
  scale: number,
) {
  dock.style.transform = `translate3d(${x / scale}px, ${y / scale}px, 0)`;
}

function getPickupScale(sourcePlacement: FavoriteDockPlacement) {
  if (prefersReducedMotion()) return 1;
  return sourcePlacement === "bottom" ? 0.95 : 1.1;
}

function getDropAnimationDuration(from: DOMRect, to: DOMRect) {
  const fromCenterX = from.left + from.width / 2;
  const fromCenterY = from.top + from.height / 2;
  const toCenterX = to.left + to.width / 2;
  const toCenterY = to.top + to.height / 2;
  const distance = Math.hypot(toCenterX - fromCenterX, toCenterY - fromCenterY);
  return Math.round(
    Math.min(
      DROP_MAX_MS,
      Math.max(DROP_MIN_MS, DROP_MIN_MS + distance * DROP_DISTANCE_FACTOR),
    ),
  );
}

export function getRightRailInset(root: Element | null | undefined) {
  if (!root) return 48;
  const styles = window.getComputedStyle(root);
  const notesWidth = Number.parseFloat(
    styles.getPropertyValue("--notes-rail-width"),
  );
  const sidebarWidth = Number.parseFloat(
    styles.getPropertyValue("--pin-sidebar-width"),
  );
  // A pinned Properties dock stands beside the rails (properties-panel.tsx).
  const dockWidth = Number.parseFloat(
    styles.getPropertyValue("--properties-dock-width"),
  );
  return (
    Math.max(
      Number.isFinite(notesWidth) ? notesWidth : 48,
      Number.isFinite(sidebarWidth) ? sidebarWidth : 0,
    ) + (Number.isFinite(dockWidth) ? dockWidth : 0)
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
      className={`pointer-events-none absolute inset-0 z-[74] bg-black/40 transition-opacity motion-reduce:transition-none ${
        visible
          ? "opacity-100 duration-[var(--motion-drag)] ease-[var(--ease-out)]"
          : "opacity-0 duration-[var(--motion-drag)] ease-[var(--ease-in)]"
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
        className="right-[calc(var(--notes-rail-width,48px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px)+0.5rem)] top-1/2 h-72 w-10 -translate-y-1/2"
        active={active === "right"}
      />
      <DropZone
        placement="bottom"
        className="bottom-0 left-0 right-[calc(var(--notes-rail-width,48px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px))] h-[49px]"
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
      className={`absolute flex items-center justify-center overflow-hidden transition-[background-color,box-shadow,opacity] duration-[var(--motion-drag)] ease-[var(--ease-out)] motion-reduce:transition-none ${className} ${
        active
          ? placement === "bottom"
            ? "bg-[var(--drag-lift-bg)] shadow-[inset_0_2px_0_var(--accent)] opacity-100"
            : "rounded-md bg-[var(--drag-lift-bg)] shadow-[inset_0_0_0_2px_var(--accent)] opacity-100"
          : placement === "bottom"
            ? "bg-[color-mix(in_srgb,var(--bg-chrome)_60%,transparent)] shadow-[inset_0_1px_0_var(--border-2)] opacity-80"
            : "rounded-md bg-[color-mix(in_srgb,var(--bg-chrome)_60%,transparent)] shadow-[inset_0_0_0_1px_var(--border-2)] opacity-80"
      }`}
    />
  );
}

function FavoriteDockTooltip({
  label,
  disabled,
  className = "",
  children,
}: {
  label: string;
  disabled: boolean;
  className?: string;
  children: ReactNode;
}) {
  // The app's one tooltip (lib/tooltip-host.ts) reads data-tip. No hint
  // while a tool is being dragged.
  return (
    <span className={`inline-flex ${className}`} data-tip={disabled ? "" : label} data-tip-side="above">
      {children}
    </span>
  );
}

function favoriteAccessibleLabel(favorite: FavoriteToolPreset) {
  const parts = [`Use pinned ${favorite.label}`];
  if (favorite.strokeStyle) {
    parts.push(`${pagePxToPt(favorite.strokeStyle.widthPx)} points`);
    parts.push(`${Math.round(favorite.strokeStyle.opacity * 100)}% opacity`);
    parts.push(`color ${favorite.strokeStyle.color}`);
  } else if (favorite.eraserSettings) {
    parts.push(`${favorite.eraserSettings.radiusPx} pixels`);
  }
  return parts.join(", ");
}

function favoriteTooltipLabel(favorite: FavoriteToolPreset) {
  // Line widths read in points, as in the bar; the eraser keeps screen px.
  if (favorite.strokeStyle) {
    return `${favorite.label} · ${pagePxToPt(favorite.strokeStyle.widthPx)} pt`;
  }
  const size = favorite.eraserSettings?.radiusPx;
  return size ? `${favorite.label} · ${size}px` : favorite.label;
}

function FavoriteToolFace({
  favorite,
  tool,
  showWidth = true,
}: {
  favorite: FavoriteToolPreset;
  tool: (typeof VIEWER_TOOLS)[number];
  /** Off while editing: the remove cross takes this corner. */
  showWidth?: boolean;
}) {
  // Points, as the options bar, the tooltip and Survey's pins read.
  const badge = favorite.strokeStyle
    ? pagePxToPt(favorite.strokeStyle.widthPx)
    : favorite.eraserSettings?.radiusPx;
  return (
    <>
      <ViewerToolIcon icon={tool.icon} />
      {favorite.strokeStyle ? (
        <span
          aria-hidden="true"
          className="absolute bottom-0.5 left-0.5 h-2 w-2 rounded-full border border-[var(--edge)] phone:bottom-1 phone:left-1 phone:h-2.5 phone:w-2.5 pointer-coarse:bottom-1 pointer-coarse:left-1 pointer-coarse:h-2.5 pointer-coarse:w-2.5"
          data-drag-keep-fill
          style={{ backgroundColor: favorite.strokeStyle.color }}
        />
      ) : null}
      {badge && showWidth ? (
        <span className="absolute right-0.5 top-0.5 text-right text-[8px] font-bold leading-[9px] tabular-nums text-[var(--text-muted)] phone:right-1.5 phone:top-1.5 pointer-coarse:right-1.5 pointer-coarse:top-1.5">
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
  if (favorite.tool === "pen" || isShapeStyleTool(favorite.tool)) {
    return styleMatches(favorite.strokeStyle, styleForTool(strokeStyles, favorite.tool));
  }
  if (favorite.tool === "highlighter") {
    return styleMatches(favorite.strokeStyle, strokeStyles.highlighter);
  }
  if (favorite.tool === "text" || favorite.tool === "callout") {
    return styleMatches(favorite.strokeStyle, styleForTool(strokeStyles, favorite.tool));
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

function IconMenuButton({
  label,
  icon,
  children,
  onClick,
  checked = false,
  disabled = false,
  role = "menuitem",
}: {
  label: string;
  icon?: typeof Settings;
  children?: ReactNode;
  onClick: () => void;
  checked?: boolean;
  disabled?: boolean;
  role?: "menuitem" | "menuitemradio";
}) {
  return (
    <button
      type="button"
      role={role}
      aria-label={label}
      aria-checked={role === "menuitemradio" ? checked : undefined}
      aria-pressed={role === "menuitem" && checked ? true : undefined}
      data-tip={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-7 w-7 phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
        checked
          ? "text-[var(--accent)]"
          : "cursor-pointer text-[var(--text-muted)] enabled:hover:bg-[var(--state-hover)] enabled:hover:text-[var(--text-primary)] enabled:active:bg-[var(--state-pressed)] enabled:active:transition-none"
      }`}
    >
      {children ??
        (icon ? (
          <MorphIcon
            icon={icon}
            size={14}
            strokeWidth={1.6}
            reducedMotion="user"
          />
        ) : null)}
    </button>
  );
}

function DuplicateToolSetIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-3.5 w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 16H6.5A2.5 2.5 0 0 1 4 13.5v-7A2.5 2.5 0 0 1 6.5 4h7A2.5 2.5 0 0 1 16 6.5V8" />
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
    </svg>
  );
}

function ToolSetGripIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <path d="M4.5 5h7" />
      <path d="M4.5 8h7" />
      <path d="M4.5 11h7" />
    </svg>
  );
}

function EllipsisIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4">
      <circle cx="4" cy="8" r="1" fill="currentColor" />
      <circle cx="8" cy="8" r="1" fill="currentColor" />
      <circle cx="12" cy="8" r="1" fill="currentColor" />
    </svg>
  );
}

function menuPositionClass(placement: FavoriteDockPlacement) {
  if (placement === "left") return "left-full top-0 ml-2";
  if (placement === "right") return "right-full top-0 mr-2";
  // On a phone the bar is centred between the two rails and the menu is
  // wider than what is left beside the gear, so the menu centres on the bar.
  return "bottom-full left-0 mb-2 phone:left-1/2 phone:-ml-28";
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
