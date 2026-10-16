"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SheetEntry } from "../floor-rail-model";
import type { PageLink } from "@/lib/indoor-page-links";
import type { FocusRect } from "./focus-layout";
import { createPagePreviewSession } from "./page-preview-session";
import { SheetPageLinkFocus } from "./sheet-page-link-focus";
import { SheetPreview } from "./sheet-preview";
import "./viewer-page-links.css";
import type { PhysicalLevelControls } from "../physical-levels/use-physical-levels";
import { LevelSelect } from "../physical-levels/level-select";

export function ViewerPageLinkOverlay({ sheets, assetIds, currentKey, onNavigate, links, onLinksChange, onExit, entryPageRect, persistence, physicalLevels }: {
  physicalLevels?: PhysicalLevelControls;
  sheets: readonly SheetEntry[]; assetIds: Readonly<Record<string, string>>; currentKey: string;
  onNavigate: (key: string) => void; links: readonly PageLink[]; onLinksChange: (links: PageLink[]) => void;
  onExit: () => void; entryPageRect?: FocusRect;
  persistence?: { status: string; editable: boolean; reload: () => void; resetStale: () => void };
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
    <div className="plh-chrome"><span title="Connections are local to this browser and device; they are not saved to the server.">
      {persistence?.status === "saving" ? "Saving…" : ["loaded", "saved", "missing"].includes(persistence?.status ?? "") ? "Saved on this device" : persistence?.status === "loading" ? "Loading device links…" : "Changes not saved"}</span>
      <button type="button" onClick={onExit}>Done</button></div>
    {persistence && !persistence.editable && !["saving", "loading"].includes(persistence.status) && <div className="plh-storage-notice" role="alert">
      {persistence.status === "stale-assets" ? <>Plans were replaced. Old connections were not applied. <button type="button" onClick={persistence.resetStale}>Discard links for replaced plans</button></> :
        <>Device links could not be loaded or changed ({persistence.status}). <button type="button" onClick={persistence.reload}>Reload saved links</button></>}
    </div>}
    <div className="plh-link-content" inert={persistence ? !persistence.editable : false} aria-busy={persistence?.status === "loading" || persistence?.status === "saving"}>
    <SheetPageLinkFocus changeNotice="Connection change requested." physicalFloors={physicalLevels?.bindings} sheets={sheets} activeAssetIds={assetIds} currentKey={currentKey} onNavigate={onNavigate}
      links={links} onLinksChange={onLinksChange} onExit={onExit} entryPageRect={entryPageRect}
      contextControls={physicalLevels && <div className="pointer-events-auto absolute left-3 top-12 z-[11] w-64 max-w-[calc(100%-24px)] rounded-lg border border-white/10 bg-[var(--bg-elev-1)] p-2">
      <LevelSelect catalog={physicalLevels} value={physicalLevels.bindings[currentKey]?.id ?? ""} allowUnassigned createForSheet={currentKey}
        label="Sheet level" onChange={id => { void physicalLevels.bindSheet(currentKey, id || null); }} />
    </div>}
      getPageSize={sheet => sizes[sheet.key] ?? { width: entryPageRect?.width || 612, height: entryPageRect?.height || 792 }}
      renderPreview={(sheet, thumbnail) => <SheetPreview key={`${assetIds[sheet.floorId]}:${sheet.key}:${thumbnail}`}
        sheet={sheet} assetId={assetIds[sheet.floorId]} thumbnail={thumbnail} session={session} onSize={onSize} />} />
    </div>
  </div>;
}
