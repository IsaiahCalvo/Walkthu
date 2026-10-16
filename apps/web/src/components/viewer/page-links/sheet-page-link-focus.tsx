"use client";

import type { ReactNode } from "react";
import type { SheetEntry } from "../floor-rail-model";
import type { PageLink } from "@/lib/indoor-page-links";
import { linkPagesFromSheets } from "./page-link-sheet-adapter";
import { PageLinkFocusView } from "./page-link-focus-view";
import type { FocusRect } from "./focus-layout";

/** Real viewer identities in; preview-only rendering and explicit link commands out. */
export function SheetPageLinkFocus({ sheets, activeAssetIds, physicalFloors, currentKey,
  links, onLinksChange, onNavigate, onExit, getPageSize, renderPreview, entryPageRect, changeNotice, contextControls }: {
  sheets: readonly SheetEntry[]; activeAssetIds: Readonly<Record<string, string>>;
  physicalFloors?: Readonly<Record<string, { id: string; label: string }>>;
  currentKey: string; links: readonly PageLink[]; onLinksChange: (links: PageLink[]) => void;
  onNavigate: (key: string) => void; onExit: () => void;
  getPageSize: (sheet: SheetEntry) => { width: number; height: number };
  renderPreview: (sheet: SheetEntry, thumbnail: boolean) => ReactNode;
  entryPageRect?: FocusRect; changeNotice?: string; contextControls?: ReactNode;
}) {
  const pages = linkPagesFromSheets(sheets, activeAssetIds, physicalFloors);
  const byKey = new Map(sheets.map(sheet => [sheet.key, sheet]));
  return <PageLinkFocusView pages={pages} links={links} currentKey={currentKey}
    onNavigate={onNavigate} onLinksChange={onLinksChange} onExit={onExit} entryPageRect={entryPageRect} changeNotice={changeNotice} contextControls={contextControls}
    getPageSize={page => getPageSize(byKey.get(page.key)!)}
    renderPreview={(page, thumbnail) => renderPreview(byKey.get(page.key)!, thumbnail)} />;
}
