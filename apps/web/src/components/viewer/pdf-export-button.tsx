"use client";

import {shouldIgnoreViewerHotkeyTarget} from "./viewer-hotkeys";
import ExportMenu from "./survey/components/ExportMenu";
import {SurveyIcon} from "./survey/SurveyIcon";
import {useTooltip} from "./survey/tabs/Tooltip";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useEffect, useEffectEvent, useState } from "react";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { consumeWalkthroughPdfExport } from "@/lib/pdf-export-requests";
import { useViewerActiveState } from "./viewer-active-state";
import { usePdfExport, resolveActivePdfFloor } from "./use-pdf-export";

export function PdfExportButton({
  walkthroughId,
  floors,
  activeFloorId,
  title,
  compact = false,
  toolbar = false,
  onPdfTools,
  onShare,
  onRequestError,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  compact?: boolean;
  toolbar?: boolean;
  onPdfTools?:()=>void;
  onShare?:()=>void;
  onRequestError?: (message:string|null)=>void;
}) {
  const { status, error, canExport, exportActiveFloor } = usePdfExport({
    walkthroughId,
    floors,
    activeFloorId,
    title,
  });
  const [requestError,setRequestError]=useState<string|null>(null);
  const activeViewer = useViewerActiveState();
  const tip=useTooltip();
  const rejectNoPdf = activeViewer.isActive && activeViewer.walkthroughId === walkthroughId
    && (activeFloorId !== null || !floors.some(floor => resolveActivePdfFloor(floors, floor.id, title))) && !resolveActivePdfFloor(floors, activeFloorId, title);
  const reportExportError = useEffectEvent(() => {
    if (status === "error" && error) onRequestError?.(error);
  });
  useEffect(() => { reportExportError(); }, [status, error]);
  const runRequestedExport = useEffectEvent(() => {
    setRequestError(null);onRequestError?.(null);
    if (rejectNoPdf) {
      consumeWalkthroughPdfExport(walkthroughId);
      setRequestError("This walkthrough has no active PDF to download.");
      onRequestError?.("This walkthrough has no active PDF to download.");
      return;
    }
    if (status === "working") { consumeWalkthroughPdfExport(walkthroughId); return; }
    if (!canExport) return;
    consumeWalkthroughPdfExport(walkthroughId);
    void exportActiveFloor();
  });
  useEffect(() => addWalkthroughEventListener("walkthrough.export.requested", ({ detail }) => {
    if (detail.walkthroughId === walkthroughId) runRequestedExport();
  }), [walkthroughId]);
  useEffect(() => {
    if ((canExport || rejectNoPdf) && consumeWalkthroughPdfExport(walkthroughId)) queueMicrotask(()=>runRequestedExport());
  }, [canExport, rejectNoPdf, status, walkthroughId]);
  useEffect(()=>{
    if(!toolbar||!canExport)return;
    const keydown=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||shouldIgnoreViewerHotkeyTarget(event.target))return;
      const key=event.key.toLowerCase();if(key!=="s"&&key!=="p")return;
      event.preventDefault();if(status!=="working")void exportActiveFloor(key==="p"?"print":"pdf");
    };
    window.addEventListener("keydown",keydown);return()=>window.removeEventListener("keydown",keydown);
  },[toolbar,canExport,status,exportActiveFloor]);
  if (!canExport && !toolbar) return requestError?<span role="alert" className="text-xs text-[var(--destructive)]">{requestError}</span>:null;
  const working = status === "working";

  if(toolbar)return <div className="survey-controls flex h-7 shrink-0 items-center" aria-busy={working}>
    <button type="button" data-testid="pdf-export-button" data-toolbar-export="true" aria-label={working?"Exporting PDF":"Export annotated PDF"} disabled={working || !canExport} onClick={()=>void exportActiveFloor()} className="chrome-control" style={{border:'none',background:'transparent',color:'var(--text-secondary)',cursor:'pointer'}} {...tip('Export annotated PDF','below')}><SurveyIcon name="download" size={16}/></button>
    <ExportMenu tooltip={tip('More export options','below')} items={working?[]:[{label:'Annotated PDF',onSelect:()=>void exportActiveFloor()},{label:'Markup only (XFDF)',title:'Your marks in a separate file for Acrobat or Bluebeam. Your PDF stays the same.',onSelect:()=>void exportActiveFloor('xfdf')},{label:'Review package (ZIP)',title:'Your marks, a log of changes and page pictures in one ZIP file. Your PDF stays the same.',onSelect:()=>void exportActiveFloor('review')},{label:'PDF tools…',title:'Merge, split, compress, make searchable and more.',onSelect:onPdfTools},{label:'Share walkthrough…',onSelect:onShare}]}/>
    {error || requestError ? <span role="alert" className="absolute right-2 top-full max-w-80 rounded border border-[var(--border-2)] bg-[var(--bg-chrome)] p-2 text-xs">{error || requestError}</span> : null}
  </div>;

  return (
    <div className="flex items-center gap-2">
      {status === "error" && error ? (
        <span
          data-testid="pdf-export-error"
          className="max-w-[220px] truncate text-[12px] text-[var(--destructive)]"
          title={error}
          role="alert"
        >
          {error}
        </span>
      ) : null}
      <button
        type="button"
        data-testid="pdf-export-button"
        onClick={() => void exportActiveFloor()}
        disabled={working}
        aria-busy={working}
        aria-label={working ? "Exporting PDF" : "Download PDF"}
        title={working ? "Exporting PDF" : "Download PDF"}
        className={`flex h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:cursor-progress disabled:opacity-60 ${compact ? "w-9" : "px-3"}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15" />
          <path d="M7 10L12 15L17 10" />
          <path d="M12 15V3" />
        </svg>
        {compact ? null : working ? "Exporting..." : "Download PDF"}
      </button>
    </div>
  );
}
