"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SheetEntry } from "../floor-rail-model";
import type { PageLink } from "@/lib/indoor-page-links";
import type { FocusRect } from "./focus-layout";
import { createPagePreviewSession } from "./page-preview-session";
import { SheetPageLinkFocus } from "./sheet-page-link-focus";
import { SheetPreview } from "./sheet-preview";
import "./viewer-page-links.css";

export function ViewerPageLinkOverlay({ sheets, assetIds, currentKey, onNavigate, links, onLinksChange, onExit, entryPageRect }: {
  sheets: readonly SheetEntry[]; assetIds: Readonly<Record<string, string>>; currentKey: string;
  onNavigate: (key: string) => void; links: readonly PageLink[]; onLinksChange: (links: PageLink[]) => void;
  onExit: () => void; entryPageRect?: FocusRect;
}) {
  const session = useMemo(() => createPagePreviewSession(), []);
  const mounted = useRef(false);
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // React Strict Mode immediately replays setup; only a real unmount owns destruction.
      queueMicrotask(() => { if (!mounted.current) session.dispose(); });
    };
  }, [session]);
  const onSize = useCallback((key: string, width: number, height: number) => {
    setSizes(previous => previous[key]?.width === width && previous[key]?.height === height ? previous : { ...previous, [key]: { width, height } });
  }, []);
  return <div className="plh-overlay" data-testid="viewer-page-link-overlay">
    <div className="plh-chrome"><span title="Connections are retained while this walkthrough view is mounted; they are not saved to the server.">Session links</span>
      <button type="button" onClick={onExit}>Done</button></div>
    <SheetPageLinkFocus sheets={sheets} activeAssetIds={assetIds} currentKey={currentKey} onNavigate={onNavigate}
      links={links} onLinksChange={onLinksChange} onExit={onExit} entryPageRect={entryPageRect}
      getPageSize={sheet => sizes[sheet.key] ?? { width: entryPageRect?.width || 612, height: entryPageRect?.height || 792 }}
      renderPreview={(sheet, thumbnail) => <SheetPreview key={`${assetIds[sheet.floorId]}:${sheet.key}:${thumbnail}`}
        sheet={sheet} assetId={assetIds[sheet.floorId]} thumbnail={thumbnail} session={session} onSize={onSize} />} />
  </div>;
}
