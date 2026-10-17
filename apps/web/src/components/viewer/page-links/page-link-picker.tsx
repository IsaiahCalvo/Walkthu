"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { neighborAt, OPPOSITE_SIDE, PAGE_SIDES, reviewPageLink,
  type LinkPage, type PageLink, type PageSide } from "@/lib/indoor-page-links";
import { conflictingLevelPages } from "../physical-levels/link-conflicts";
import { LinkIcon } from "./link-icon";
import { TemporaryScrollList } from "./temporary-scroll-list";

const LABEL = { top: "above", right: "to the right", bottom: "below", left: "to the left" };
const EDGE = { top: "Top", right: "Right", bottom: "Bottom", left: "Left" };
function blockedCaption(reason: string | null) {
  if (reason?.includes("Different physical floor")) return "Different floor";
  if (reason?.includes("different confirmed physical floors")) return "Conflicting floor links";
  if (reason?.includes("loop")) return "Conflicting page links";
  if (reason?.includes("another side")) return "Linked on another edge";
  return "Already linked";
}

export function connectionCaption(pages: readonly LinkPage[], links: readonly PageLink[], key: string) {
  return PAGE_SIDES.flatMap(side => {
    const n = neighborAt(links, key, side);
    const page = n && pages.find(p => p.key === n.key);
    return page ? [`${EDGE[side]} → Page ${page.sheetNumber}`] : [];
  }).join(" · ") || "No links";
}

export function PageLinkPicker({ pages, links, current, side, onClose, onConnect, onUnlink,
  onNavigate, renderPreview }: {
  pages: readonly LinkPage[]; links: readonly PageLink[]; current: LinkPage; side: PageSide;
  onClose: () => void; onConnect: (key: string, replace: boolean) => void;
  onUnlink: () => void; onNavigate: (key: string) => void;
  renderPreview: (page: LinkPage, thumbnail: boolean) => ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const occupied = neighborAt(links, current.key, side);
  const [choosing, setChoosing] = useState(!occupied);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const descriptionPrefix = useId();
  useEffect(() => {
    if (reviewing || removing) panelRef.current?.querySelector<HTMLButtonElement>("footer .plf-primary")?.focus({ preventScroll: true });
    else if (choosing) searchRef.current?.focus({ preventScroll: true });
    else panelRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [choosing, reviewing, removing]);
  const lookup = (key: string) => pages.find(p => p.key === key)!;
  const selectedPage = selected && pages.find(p => p.key === selected);
  const review = selectedPage ? reviewPageLink(pages, links, current.key, side, selectedPage.key) : null;
  const candidates = pages.filter(p => p.key !== current.key &&
    `${p.sheetNumber} ${p.title} ${p.physicalFloorLabel ?? "unassigned"}`.toLowerCase().includes(search.toLowerCase()));
  const conflicts = conflictingLevelPages(pages, links);
  const existing = occupied && lookup(occupied.key);
  const pending = existing && (!current.physicalFloorId || !existing.physicalFloorId);
  const floorConflict = conflicts.has(current.key) || !!(existing && conflicts.has(existing.key));
  return <div ref={panelRef} className="plf-picker" role="dialog" aria-label={`Link a page ${LABEL[side]}`}>
    <header><h2>{existing && !choosing ? "Connected page" : `Link a page ${LABEL[side]}`}</h2>
      <button type="button" aria-label="Close page picker" onClick={onClose}><LinkIcon name="close" size={16} /></button></header>
    {existing && !choosing ? <>
      <div className="plf-existing">{renderPreview(existing, true)}<strong>Page {existing.sheetNumber}</strong>
        <span>{existing.title}</span><small>{existing.physicalFloorLabel ?? "Level unassigned"}</small><small>{floorConflict ? "Level conflict — review this connection group" : pending ? "Pending floor confirmation" : "Connected"}</small></div>
      <footer>{removing ? <><p>Remove Page {current.sheetNumber} {EDGE[side].toLowerCase()} → Page {existing.sheetNumber} from both pages?</p>
        <button type="button" onClick={() => setRemoving(false)}>Keep connection</button>
        <button type="button" className="plf-primary" onClick={onUnlink}>Unlink both pages</button></> : <>
        <button type="button" className="plf-primary" onClick={() => onNavigate(existing.key)}>Open Page {existing.sheetNumber}</button>
        <button type="button" onClick={() => setChoosing(true)}>Choose a different page</button>
        <button type="button" onClick={() => setRemoving(true)}>Unlink connection</button></>}</footer>
    </> : <>
      <label className="plf-search"><LinkIcon name="search" size={16} /><input ref={searchRef} type="search" aria-label="Find a page" placeholder="Search pages…" value={search}
        onChange={e => { setSearch(e.target.value); setSelected(null); setReviewing(false); }} /></label>
      <TemporaryScrollList className="plf-results" aria-label="Available pages">
        {candidates.map(page => {
          const assessment = reviewPageLink(pages, links, current.key, side, page.key);
          const reciprocal = neighborAt(links, page.key, OPPOSITE_SIDE[side]);
          // Encode code units so arbitrary page keys cannot collide or introduce ID whitespace.
          const detailsId = `${descriptionPrefix}-${page.key.split("").map(char => char.charCodeAt(0).toString(16)).join("-")}`;
          const pendingFloor = assessment.allowed && assessment.status === "pending-floor";
          return <button type="button" key={page.key} className="plf-candidate" aria-pressed={selected === page.key}
            disabled={!assessment.allowed} aria-label={`Page ${page.sheetNumber}, ${page.title}. ${assessment.allowed ? "Available" : assessment.reason}`}
            aria-describedby={`${detailsId}-connections ${detailsId}-edge${pendingFloor ? ` ${detailsId}-floor` : ""}${conflicts.has(page.key) ? ` ${detailsId}-conflict` : ""}`}
            onClick={() => { setSelected(page.key); setReviewing(false); }}>
            <span className="plf-thumb">{renderPreview(page, true)}</span><span className="plf-candidate-copy"><strong>Page {page.sheetNumber}</strong><small>{page.title}</small><small>{page.physicalFloorLabel ?? "Level unassigned"}</small>
              <small id={`${detailsId}-connections`}>{connectionCaption(pages, links, page.key)}</small>
              <small id={`${detailsId}-edge`} className={reciprocal ? "plf-warning" : undefined}>{assessment.allowed ?
                reciprocal ? `${EDGE[OPPOSITE_SIDE[side]]} edge occupied` : `${EDGE[OPPOSITE_SIDE[side]]} edge free` : blockedCaption(assessment.reason)}</small>
              {conflicts.has(page.key) && <small id={`${detailsId}-conflict`} className="plf-warning">Level conflict in existing links</small>}
              {pendingFloor && <small id={`${detailsId}-floor`}>Floor unassigned</small>}
            </span></button>;
        })}
        {!candidates.length && <p className="plf-empty">No pages match “{search}”.</p>}
      </TemporaryScrollList>
      <footer>
        {selectedPage && review?.allowed && reviewing ? <>
          <strong>Page {current.sheetNumber} {EDGE[side].toLowerCase()} → Page {selectedPage.sheetNumber}</strong>
          {review.displaced.map(link => <p className="plf-warning" key={`${link.from}:${link.side}`}>
            Page {lookup(link.from).sheetNumber} {EDGE[link.side].toLowerCase()} → Page {lookup(link.to).sheetNumber} will be unlinked in both directions.</p>)}
          {review.status === "pending-floor" && <p>Floor unassigned: this link stays pending.</p>}
          <button type="button" onClick={() => setReviewing(false)}>Back</button>
          <button type="button" className="plf-primary" onClick={() => onConnect(selectedPage.key, review.displaced.length > 0)}>
            {review.displaced.length ? "Replace and connect" : review.status === "pending-floor" ? "Add pending connection" : "Connect pages"}</button>
        </> : <button type="button" className="plf-primary" disabled={!review?.allowed} onClick={() => setReviewing(true)}>
          {review?.displaced.length ? "Review replacement" : "Continue"}</button>}
      </footer>
    </>}
  </div>;
}
