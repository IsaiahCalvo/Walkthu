"use client";

import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {isPhonePageRail, subscribePhonePageRail} from "./floor-rail-layout";
import DismissBarrier from "./survey/components/DismissBarrier";
import { PageMenuList } from "./survey/sidebar/PageActionsMenu";
import { buildCanvasPageItems, buildPageMenuItems, runPageMenuAction } from "./survey/sidebar/pageMenuItems";

export type SheetPageMenuState = {
  key: string;
  keys: string[];
  x: number;
  y: number;
  opener: HTMLElement;
};

export function SheetPageMenu({
  menu,
  pageKeys,
  clipboard,
  clipboardType = "cut",
  hasTransform = false,
  annotationPaste,
  canvasActions,
  annotationPasteDisabled = false,
  onPick,
  canDelete = false,
  onClose,
}: {
  menu: SheetPageMenuState;
  pageKeys: string[];
  clipboard: string[];
  clipboardType?: "cut" | "copy";
  hasTransform?: boolean;
  annotationPaste?: () => void;
  canvasActions?: { selectAll: () => void; pasteInPlace: () => void; setScale?:()=>void };
  annotationPasteDisabled?: boolean;
  canDelete?: boolean;
  onPick: (action: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mobile = useSyncExternalStore(subscribePhonePageRail, isPhonePageRail, () => false);
  const pageNumber = pageKeys.indexOf(menu.key) + 1;
  const place = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    const bounds = node.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    node.style.left = `${Math.max(left + 8, Math.min(menu.x, left + width - bounds.width - 8))}px`;
    node.style.top = `${Math.max(top + 8, Math.min(menu.y, top + height - bounds.height - 8))}px`;
    node.style.maxHeight = `${Math.max(80, height - 16)}px`;
  }, [menu.x, menu.y]);
  useLayoutEffect(() => {
    place();
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [place, menu.key, menu.keys.length]);
  const many = menu.keys.length > 1;
  return createPortal(
    <>
      <DismissBarrier
        active
        onDismiss={() => {
          onClose();
          menu.opener.focus({ preventScroll: true });
        }}
        insideRefs={[ref]}
        menu
      />
      <div
        ref={ref}
        role="menu"
        aria-label={
          many
            ? `${menu.keys.length} pages actions`
            : `Page ${pageNumber} actions`
        }
        className="viewer-editorial survey-controls app-scrollbar"
        style={{
          position: "fixed",
          left: menu.x,
          top: menu.y,
          zIndex: 9000,
          minWidth: mobile ? 188 : canvasActions ? 160 : 180,
          lineHeight:"normal",
          maxWidth: "calc(100vw - 16px)",
          overflowY: "auto",
          fontFamily: "var(--font-ui)",
          padding: mobile ? 6 : 4,
          background: mobile ? "var(--surface-1)" : "var(--surface-3)",
          border: "1px solid var(--border-1)",
          borderRadius: "var(--radius-md, 8px)",
          boxShadow: "var(--shadow-popover, 0 6px 24px #0005)",
        }}
      >
        <PageMenuList
          key={`${menu.key}:${menu.keys.join(",")}:${menu.x}:${menu.y}`}
          mobile={mobile}
          onLayout={place}
          onPick={(action) => {
            if (action === "pasteAnnotation") {
              onClose();
              annotationPaste?.();
            } else if (canvasActions && runPageMenuAction(action, pageNumber, {
              selectAll: () => { onClose(); canvasActions.selectAll(); },
              pasteInPlace: () => { onClose(); canvasActions.pasteInPlace(); },
              ...(canvasActions.setScale?{setScale:()=>{onClose();canvasActions.setScale?.();}}:{}),
            })) {
              return;
            } else onPick(action);
          }}
          items={[
            ...(annotationPaste
              ? [
                  {
                    key: "pasteAnnotation",
                    label: "Paste",
                    icon: "paste",
                    disabled: annotationPasteDisabled,
                  },
                  { key: "annotationPageSep", separator: true },
                ]
              : []),
            ...(canvasActions ? [
              ...buildCanvasPageItems({
                available: { selectAll: true, pasteInPlace: true, setScale: Boolean(canvasActions.setScale) },
                canPasteInPlace: !annotationPasteDisabled,
              }),
              { key: "canvasPageSep", separator: true },
            ] : []),
            ...buildPageMenuItems({
              pageNumber,
              pageNumbers: menu.keys.map((key) => pageKeys.indexOf(key) + 1),
              pageCount: pageKeys.length,
              clipboardPage:
                clipboard.length === 1
                  ? pageKeys.indexOf(clipboard[0]) + 1
                  : clipboard.length
                    ? clipboard.map((key) => pageKeys.indexOf(key) + 1)
                    : null,
              clipboardType: clipboard.length ? clipboardType : null,
              hasTransform,
              move: many || !mobile
                ? null
                : {
                    canUp: pageNumber > 1,
                    canDown: pageNumber < pageKeys.length,
                  },
              available: {
                cut: true,
                paste: true,
                copy: canDelete,
                duplicate: canDelete,
                insertBlank: canDelete,
                rotate: canDelete,
                mirror: canDelete,
                reset: canDelete,
                delete: canDelete,
              },
              compact: Boolean(mobile),
            }),
          ]}
        />
      </div>
    </>,
    document.body,
  );
}
