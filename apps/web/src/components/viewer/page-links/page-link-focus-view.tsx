"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { connectPageSide, neighborAt, PAGE_SIDES, retainCurrentPageLinks, unlinkPageSide,
  type LinkPage, type PageLink, type PageSide } from "@/lib/indoor-page-links";
import { getPageLinkFocusLayout, type FocusRect } from "./focus-layout";
import { conflictingLevelPages } from "../physical-levels/link-conflicts";
import { LinkIcon } from "./link-icon";
import { PageLinkPicker } from "./page-link-picker";
import { useIsReadonly } from "../viewer-mode";
import "./page-link-focus.css";

/** Preview-only leaf: never registers duplicate PDF canvases or consumes physical pose. */
export function PageLinkFocusView({ pages, links, currentKey, onNavigate, onLinksChange,
  getPageSize, renderPreview, onExit, entryPageRect, changeNotice, contextControls }: {
  pages: readonly LinkPage[]; links: readonly PageLink[]; currentKey: string;
  onNavigate: (key: string) => void; onLinksChange: (links: PageLink[]) => void; onExit: () => void;
  getPageSize: (page: LinkPage) => { width: number; height: number };
  renderPreview: (page: LinkPage, thumbnail: boolean) => ReactNode;
  entryPageRect?: FocusRect; changeNotice?: string; contextControls?: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [side, setSide] = useState<PageSide | null>(null);
  const [notice, setNotice] = useState("");
  const [entryArrived, setEntryArrived] = useState(!entryPageRect);
  // Rail navigation cancels entry animation; its new page has no entry rectangle to await.
  const arrived = !entryPageRect || entryArrived;
  const readonly = useIsReadonly();
  const current = pages.find(p => p.key === currentKey);
  const safeLinks = retainCurrentPageLinks(pages, links);
  const levelConflict = conflictingLevelPages(pages, safeLinks).has(currentKey);
  const pageSize = current ? getPageSize(current) : { width: 1, height: 1 };
  const layout = getPageLinkFocusLayout({ viewportWidth: size.width, viewportHeight: size.height,
    pageWidth: pageSize.width, pageHeight: pageSize.height, selectedSide: side });
  const revisionKey = pages.map(p => `${p.key}:${p.assetId}`).join("|");
  function closePicker() { setSide(null); opener.current?.focus({ preventScroll: true }); }
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    node.focus({ preventScroll: true });
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!entryPageRect) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setEntryArrived(true));
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [entryPageRect]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation();
      if (side && !readonly && current) closePicker(); else onExit();
    };
    const node = rootRef.current;
    node?.addEventListener("keydown", escape);
    return () => node?.removeEventListener("keydown", escape);
  }, [side, onExit, readonly, current]);
  if (readonly || !current) return <section className="plf-focus" ref={rootRef} tabIndex={-1} aria-label="Page connections">
    <div className="plf-lost" role="status">{readonly ? "Page linking is unavailable in this view." : "This page is no longer available."}<button onClick={onExit}>Done</button></div>
  </section>;
  const rect = (r: { x: number; y: number; width: number; height: number }) => ({ left: r.x, top: r.y, width: r.width, height: r.height });
  return <section className="plf-focus" ref={rootRef} tabIndex={-1} data-arrived={arrived} aria-label={`Link pages around Page ${current.sheetNumber}`}>
    {contextControls && <div data-page-link-context-controls hidden={side !== null} inert={side !== null}
      aria-hidden={side !== null} style={{ display: side !== null ? "none" : undefined }}>
      {contextControls}
    </div>}
    <div className="plf-plan" style={rect(!arrived && entryPageRect ? entryPageRect : layout.page)}>{renderPreview(current, false)}</div>
    {PAGE_SIDES.map(edge => {
      const control = layout.controls[edge];
      const neighbor = neighborAt(safeLinks, currentKey, edge);
      const target = neighbor && pages.find(p => p.key === neighbor.key);
      return <button type="button" key={edge} className="plf-edge" data-side={edge}
        aria-label={target ? `Manage ${edge} connection to Page ${target.sheetNumber}` : `Connect page ${edge}`}
        aria-expanded={side === edge} aria-haspopup="dialog" onClick={event => { opener.current = event.currentTarget; setSide(side === edge ? null : edge); }}
        style={{ left: control.x - control.hitSize / 2, top: control.y - control.hitSize / 2, width: control.hitSize, height: control.hitSize }}>
        <span className="plf-edge-disc" data-connected={!!target} style={{ width: control.visibleSize, height: control.visibleSize }}>
          {target ? <span className="plf-edge-number">{target.sheetNumber}</span> : <LinkIcon name="plus" size={14} />}
        </span></button>;
    })}
    <span className="plf-page-caption" style={{ left: layout.page.x, top: layout.page.y + layout.page.height + 48, width: layout.page.width }}>Page {current.sheetNumber} of {pages.length}</span>
    {side && layout.picker && <div className="plf-picker-position" data-placement={layout.picker.mode} data-side={side} style={rect(layout.picker)}>
      <PageLinkPicker key={`${currentKey}:${revisionKey}:${side}`} pages={pages} links={safeLinks} current={current} side={side}
        renderPreview={renderPreview} onClose={closePicker} onNavigate={key => { closePicker(); onNavigate(key); }}
        onUnlink={() => { onLinksChange(unlinkPageSide(safeLinks, currentKey, side)); closePicker(); setNotice(changeNotice ?? "Unlinked both pages."); }}
        onConnect={(key, replace) => {
          try { const next = connectPageSide(pages, safeLinks, currentKey, side, key, { replace }); onLinksChange(next); closePicker(); setNotice(changeNotice ?? (next.at(-1)?.status === "pending-floor" ? "Connected; floor confirmation pending." : "Connected both page edges.")); }
          catch (error) { setNotice(error instanceof Error ? error.message : "Connection unavailable."); }
        }} />
    </div>}
    <div className={side ? "sr-only" : "plf-notice"} role="status" aria-live="polite">{levelConflict ? "Linked pages have conflicting physical levels. Review their sheet levels or unlink the connection. " : ""}{safeLinks.length < links.length ? "Some links reference an older plan revision and are hidden. " : ""}{notice}</div>
  </section>;
}
