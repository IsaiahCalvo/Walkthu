"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { retainCurrentPageLinks, type PageLink } from "@/lib/indoor-page-links";
import type { FloorRecord } from "@/lib/walkthroughs";
import { resolveActiveFloorAsset, type SheetEntry } from "../floor-rail-model";
import type { FocusRect } from "./focus-layout";
import { linkPagesFromSheets } from "./page-link-sheet-adapter";

/** Focus navigation is local: never jump the production canvas or infer physical pose. */
export function useViewerPageLinks({ walkthroughId, sheets, floors, sourceKey, enabled, open, setOpen,
  viewportRef, cancelNavigation, captureView }: {
  walkthroughId: string; sheets: readonly SheetEntry[]; floors: readonly FloorRecord[];
  sourceKey: string | null; enabled: boolean; open: boolean; setOpen: (open: boolean) => void;
  viewportRef: RefObject<HTMLDivElement | null>; cancelNavigation: () => void;
  captureView: () => () => void;
}) {
  const [stored, setStored] = useState<{ walkthroughId: string; links: PageLink[] }>({ walkthroughId, links: [] });
  const links = stored.walkthroughId === walkthroughId ? stored.links : [];
  const setLinks = useCallback((next: PageLink[]) => setStored({ walkthroughId, links: next }), [walkthroughId]);
  const [selection, setSelection] = useState<{ key: string; entryPageRect?: FocusRect; signature: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const restore = useRef<(() => void) | null>(null);
  const assetIds = useMemo(() => Object.fromEntries(floors.flatMap(floor => {
    const asset = resolveActiveFloorAsset(floor);
    return asset ? [[floor.id, asset.id]] : [];
  })), [floors]);
  const signature = `${walkthroughId}:${JSON.stringify(assetIds)}`;
  const active = open && enabled && selection?.signature === signature && sheets.some(sheet => sheet.key === selection.key);
  const exit = useCallback((restoreFocus = true) => {
    restore.current?.();
    restore.current = null;
    setOpen(false);
    if (restoreFocus) opener.current?.focus({ preventScroll: true });
  }, [setOpen]);
  useEffect(() => { if (open && !active) exit(); }, [active, exit, open]);
  const enter = useCallback(() => {
    const current = sheets.find(sheet => sheet.key === sourceKey) ?? sheets[0];
    if (!enabled || !current) return;
    cancelNavigation();
    const restoreView = captureView();
    const scrolls: Array<{ element: HTMLElement; left: number; top: number }> = [];
    for (let element: HTMLElement | null = viewportRef.current; element; element = element.parentElement) {
      scrolls.push({ element, left: element.scrollLeft, top: element.scrollTop });
      if (element.dataset.testid === "walkthrough-viewer") break;
    }
    restore.current = () => {
      restoreView();
      scrolls.forEach(({ element, left, top }) => {
        if (element.isConnected) { element.scrollLeft = left; element.scrollTop = top; }
      });
    };
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const viewport = viewportRef.current;
    const target = viewport && Array.from(viewport.querySelectorAll<HTMLElement>("[data-page-key]")).find(element => element.dataset.pageKey === current.key);
    const bounds = target?.getBoundingClientRect();
    const parent = viewport?.getBoundingClientRect();
    const entryPageRect = bounds && parent && bounds.width > 0 && bounds.height > 0 ? {
      x: bounds.left - parent.left, y: bounds.top - parent.top, width: bounds.width, height: bounds.height,
    } : undefined;
    setSelection({ key: current.key, signature, entryPageRect });
    setOpen(true);
  }, [cancelNavigation, captureView, enabled, setOpen, sheets, signature, sourceKey, viewportRef]);
  const navigate = useCallback((key: string) => {
    if (sheets.some(sheet => sheet.key === key)) setSelection(previous => previous ? { ...previous, key, entryPageRect: undefined } : previous);
  }, [sheets]);
  const currentLinks = retainCurrentPageLinks(linkPagesFromSheets(sheets, assetIds), links);
  return { active, enter, exit, navigate, currentKey: selection?.key ?? sourceKey ?? sheets[0]?.key,
    entryPageRect: selection?.entryPageRect, assetIds, links: currentLinks, setLinks };
}
