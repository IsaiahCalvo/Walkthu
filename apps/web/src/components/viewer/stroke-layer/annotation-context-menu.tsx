"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import MarkMenuBody from "../survey/components/MarkMenuBody";
import {
  layoutContextMenuItems,
  type MarkMenuItem,
} from "../survey/utils/contextMenuLayout";
import {
  clampFloatingMenuPosition,
  getPageViewportBounds,
} from "../survey/utils/floatingUiGeometry";
import "../survey/annotationContextMenu.css";

export type AnnotationMenuTarget = {
  x: number;
  y: number;
  pageKey: string;
  ids: string[];
  touch: boolean;
};
export function AnnotationContextMenu({
  target,
  items,
  onClose,
}: {
  target: AnnotationMenuTarget;
  items: MarkMenuItem[];
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const mobile = typeof window !== "undefined" && window.innerWidth < 600;
  useEffect(() => {
    const pointer = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target))
        onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("wheel", onClose, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("wheel", onClose);
    };
  }, [onClose]);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const page = document.querySelector(
      `[data-page-key="${CSS.escape(target.pageKey)}"]`,
    );
    const rect = node.getBoundingClientRect(),
      bounds = getPageViewportBounds(
        page?.getBoundingClientRect() ?? null,
        window.innerWidth,
        window.innerHeight,
        mobile ? 0 : 48,
      );
    const pos = clampFloatingMenuPosition({
      ...target,
      width: rect.width,
      height: rect.height,
      bounds,
    });
    node.style.left = `${pos.left}px`;
    node.style.top = `${pos.top}px`;
    node.dataset.side = pos.top < target.y - 0.5 ? "top" : "bottom";
    node.focus({ preventScroll: true });
  }, [target, mobile]);
  const layout = mobile ? null : layoutContextMenuItems(items);
  return createPortal(
    <div
      ref={root}
      tabIndex={-1}
      role="menu"
      aria-label="Annotation actions"
      data-annotation-context-menu="true"
      data-touch-rows={target.touch ? "true" : undefined}
      className="survey-controls annotation-context-menu"
      style={{
        position: "fixed",
        left: target.x,
        top: target.y,
        background: "var(--surface-2)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-popover)",
        zIndex: 10000,
        minWidth: mobile ? 176 : 160,
        padding: mobile ? 6 : 4,
        fontSize: mobile ? 15 : 12.5,
        color: "var(--text-2)",
        fontFamily: "var(--font-ui)",
        maxHeight: "calc(100dvh - 16px)",
        overflowY: mobile ? "auto" : undefined,
      }}
    >
      {mobile ? (
        <div className="px-2 py-1 text-xs text-[var(--text-3)]">
          {target.ids.length ? "Annotation" : "Page"}
        </div>
      ) : null}
      {layout ? (
        <MarkMenuBody layout={layout} touchRows={target.touch} />
      ) : (
        items.map((item) => (
          <button
            key={item.key}
            type="button"
            role="menuitem"
            aria-disabled={item.disabled || undefined}
            onClick={item.disabled ? undefined : item.onClick}
            className="annotation-menu-row w-full text-left"
            style={{
              minHeight: mobile ? 44 : undefined,
              color: item.key === "delete" ? "var(--danger-text)" : undefined,
            }}
          >
            {item.label}
          </button>
        ))
      )}
    </div>,
    document.body,
  );
}
