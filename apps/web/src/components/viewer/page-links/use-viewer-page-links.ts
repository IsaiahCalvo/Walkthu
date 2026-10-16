"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { retainCurrentPageLinks, type PageLink } from "@/lib/indoor-page-links";
import type { FloorRecord } from "@/lib/walkthroughs";
import { resolveActiveFloorAsset, type SheetEntry } from "../floor-rail-model";
import type { FocusRect } from "./focus-layout";
import { PageLinkLocalStore, type PageLinkLocalResult } from "./page-link-local-store";
import { linkPagesFromSheets } from "./page-link-sheet-adapter";

/** Focus navigation is local: never jump the production canvas or infer physical pose. */
export function useViewerPageLinks({ walkthroughId, ownerId, sheets, floors, sourceKey, enabled, open, setOpen,
  viewportRef, cancelNavigation, captureView, pdfPageCounts, pdfMetadataAssets, physicalFloors = {} }: {
  physicalFloors?: Readonly<Record<string, { id: string; label: string }>>;
  pdfPageCounts: Readonly<Record<string, number>>; pdfMetadataAssets: Readonly<Record<string, string>>;
  walkthroughId: string; ownerId: string; sheets: readonly SheetEntry[]; floors: readonly FloorRecord[];
  sourceKey: string | null; enabled: boolean; open: boolean; setOpen: (open: boolean) => void;
  viewportRef: RefObject<HTMLDivElement | null>; cancelNavigation: () => void;
  captureView: () => () => void;
}) {
  const [selection, setSelection] = useState<{ key: string; entryPageRect?: FocusRect; signature: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const restore = useRef<(() => void) | null>(null);
  const assetIds = useMemo(() => Object.fromEntries(floors.flatMap(floor => {
    const asset = resolveActiveFloorAsset(floor);
    return asset ? [[floor.id, asset.id]] : [];
  })), [floors]);
  const pages = useMemo(() => linkPagesFromSheets(sheets, assetIds), [sheets, assetIds]);
  const scope = JSON.stringify([ownerId, walkthroughId, assetIds]);
  const ready = floors.every(floor => {
    const asset = resolveActiveFloorAsset(floor);
    return !asset || asset.format !== "pdf" || (pdfMetadataAssets[floor.id] === asset.id &&
      Number.isSafeInteger(pdfPageCounts[floor.id]) && pdfPageCounts[floor.id] > 0);
  });
  // Node counts, titles and refreshed signed URLs cannot reload or erase a local graph.
  const topology = JSON.stringify(pages.map(page => ({ ...page, title: "", sheetNumber: page.pageIndex + 1 })));
  const storagePages = useMemo(() => JSON.parse(topology) as typeof pages, [topology]);
  const store = useMemo(() => new PageLinkLocalStore({ ownerId, walkthroughId, readOnly: !enabled }),
    [ownerId, walkthroughId, enabled]);
  const [stored, setStored] = useState<{ scope: string; requestKey: string; links: PageLink[]; result: PageLinkLocalResult | null }>({ scope, requestKey: "", links: [], result: null });
  const generation = useRef(0);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([scope, topology, enabled, ready, reload]);
  useEffect(() => {
    const ticket = ++generation.current;
    busy.current = false;
    if (!ready) return () => { generation.current = ticket + 1; };
    void store.load(storagePages).then(result => {
      if (ticket !== generation.current) return;
      setStored(previous => ({ scope, requestKey, links: "links" in result ? result.links :
        ["unavailable", "denied", "blocked", "quota"].includes(result.status) && previous.scope === scope ? previous.links : [], result }));
      setSaving(false);
    });
    return () => { generation.current = ticket + 1; };
  }, [store, storagePages, scope, ready, requestKey]);
  const result = stored.requestKey === requestKey ? stored.result : null;
  const links = stored.scope === scope ? stored.links : [];
  const writable = !saving && result && ["loaded", "saved", "missing", "unavailable", "denied", "blocked", "quota"].includes(result.status);
  const setLinks = useCallback((next: PageLink[]) => {
    if (!enabled || !writable || busy.current) return;
    busy.current = true; setSaving(true);
    const ticket = generation.current;
    const version = result && "version" in result ? result.version ?? 0 : 0;
    void store.save(storagePages, next.map(link => ({ ...link, status: "pending-floor" as const })), version).then(saved => {
      if (ticket !== generation.current) return;
      const unavailable = ["unavailable", "denied", "blocked", "quota"].includes(saved.status);
      setStored(previous => ({ scope, requestKey, links: "links" in saved ? saved.links : unavailable ? next : previous.links, result: saved }));
    }).finally(() => { if (ticket === generation.current) { busy.current = false; setSaving(false); } });
  }, [enabled, writable, result, store, storagePages, scope, requestKey, setSaving, setStored]);
  const resetStale = useCallback(() => {
    if (!enabled || !ready || busy.current || result?.status !== "stale-assets" || !result.version) return;
    busy.current = true; setSaving(true);
    const ticket = generation.current;
    void store.resetStale(storagePages, result.version).then(saved => {
      if (ticket === generation.current) setStored({ scope, requestKey, links: "links" in saved ? saved.links : [], result: saved });
    }).finally(() => { if (ticket === generation.current) { busy.current = false; setSaving(false); } });
  }, [enabled, ready, result, store, storagePages, scope, requestKey, setSaving, setStored]);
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
  const currentLinks = retainCurrentPageLinks(pages, links).map(link => ({ ...link, status: (physicalFloors[link.from] && physicalFloors[link.to] && physicalFloors[link.from].id === physicalFloors[link.to].id ? "confirmed" : "pending-floor") as PageLink["status"] }));
  return { active, enter, exit, navigate, currentKey: selection?.key ?? sourceKey ?? sheets[0]?.key,
    entryPageRect: selection?.entryPageRect, assetIds, links: currentLinks, setLinks,
    persistence: { status: !result ? "loading" : saving ? "saving" : result.status, editable: Boolean(writable),
      reload: () => setReload(value => value + 1), resetStale } };
}
