"use client";

import { openKeyboardShortcuts } from "@/components/viewer/survey/utils/keyboardShortcuts";
import { ViewerCanvasLoading } from "../viewer/viewer-canvas-loading";
import type { CSSProperties } from "react";
import QuietLoading from "@/components/viewer/survey/components/QuietLoading";
import { SurveyToolbarMainRow } from "@/components/viewer/survey/toolbar-main-row";
import { TooltipProvider } from "@/components/viewer/survey/tabs/Tooltip";
import { SurveyIcon } from "@/components/viewer/survey/SurveyIcon";
import { SelectionModeControls } from "@/components/viewer/survey/selection-mode-controls";
import { selectionModeStore } from "@/components/viewer/survey/selection-mode-store";
import { getSelectFamilyTransition } from "@/components/viewer/survey/utils/selectModes";
import { ToolbarToolButton, ViewerToolGroupButton } from "@/components/viewer/viewer-tool-button";
import { VIEWER_TOOLS, type ToolId } from "@/components/viewer/viewer-tool-catalog";
import { FloorRailButtons } from "@/components/viewer/floor-rail-buttons";
import { GlobalWorkspaceRail } from "@/components/viewer/pin-layer/global-workspace-rail";
import { updateOpeningChrome, useOpeningChrome } from "@/components/viewer/opening-chrome-state";
import { AccountMenu } from "./account-menu";
import "@/components/viewer/survey/survey-dropdown-controls.css";


const GROUPS = [
  { label: "Draw tools", icon: "drawGroup", tools: ["pen", "highlighter", "eraser"] },
  { label: "Shape tools", icon: "shapes", tools: ["shape-rect", "shape-ellipse", "shape-polygon", "shape-polyline", "shape-line", "shape-arrow"] },
  { label: "Text tools", icon: "scanText", tools: ["text", "callout"] },
] as const;

// This shell ships without the PDF engine. Choices carry into the viewer when
// its module arrives, so opening a large file does not block the app chrome.
export function WalkthroughLoading({ name, walkthroughId = "", readonly = false }: { name?: string; walkthroughId?: string; readonly?: boolean }) {
  const state = useOpeningChrome(walkthroughId);
  const tool = state.tool ?? "select";
  const pick = (tool: ToolId) => updateOpeningChrome(walkthroughId, { tool });
  const group = GROUPS.find(group => (group.tools as readonly string[]).includes(tool));
  return (
    <TooltipProvider><div data-testid="walkthrough-viewer" data-loading="true" aria-label="Loading walkthrough"
      className="viewer-editorial survey-controls flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]"
      style={{ "--text-3": "var(--text-muted)", "--text-2": "var(--text-secondary)" } as CSSProperties}>
      <div data-testid="viewer-toolbar" className="survey-toolbar-chrome relative z-50 shrink-0"><SurveyToolbarMainRow
        left={<>{(readonly ? ["pan", "select"] : ["pan", "select", "place-node"]).map(id => <ToolbarToolButton key={id} tool={VIEWER_TOOLS.find(t => t.id === id)!} activeTool={tool} onClick={pick} />)}</>}
        groups={!readonly ? <>{GROUPS.map(group => <ViewerToolGroupButton key={group.label} label={group.label} icon={group.icon} pressed={(group.tools as readonly string[]).includes(tool)} onClick={() => pick(group.tools[0])} />)}</> : null}
        loadout={tool === "select" || tool === "text-select" ? <SelectionModeControls onChange={mode => { selectionModeStore.set({ mode }); pick(getSelectFamilyTransition(mode).activeTool); }} /> : group ? <div data-chrome-subtools-host="true" className="flex items-center gap-1.5">{group.tools.map(id => <ToolbarToolButton key={id} tool={VIEWER_TOOLS.find(t => t.id === id)!} activeTool={tool} onClick={pick} />)}</div> : null}
        extras={null} history={<>{["undo", "redo"].map(icon => <button key={icon} type="button" disabled aria-label={icon === "undo" ? "Undo" : "Redo"} className="chrome-control opacity-40"><SurveyIcon name={icon} size={16} /></button>)}</>}
        actions={<><div className="flex h-7 items-center"><button type="button" aria-label="Export annotated PDF" disabled className="chrome-control opacity-40"><SurveyIcon name="download" size={16} /></button><button type="button" aria-label="More export options" disabled className="chrome-control opacity-40" style={{width:16,minWidth:16,padding:"0 2px"}}><SurveyIcon name="chevronDown" size={10} /></button></div>{!readonly ? <button type="button" disabled className="rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-white opacity-60">Start</button> : null}</>}
      /></div>
      <div className="relative min-h-0 flex-1">
        <ViewerCanvasLoading name={name} inset />
        <aside className="absolute inset-y-0 left-0 z-[80] flex w-12 flex-col border-r border-[var(--border-1)] bg-[var(--bg-chrome)]">
          <FloorRailButtons selected={state.left ?? null} onSelect={left => updateOpeningChrome(walkthroughId, { left: state.left === left ? null : left })} />
          <div className="mt-auto flex flex-col items-center border-t border-[var(--border-1)] p-1">
            <button type="button" aria-label="Keyboard shortcuts" onClick={openKeyboardShortcuts} className="flex h-10 w-full items-center justify-center text-[var(--text-muted)]"><SurveyIcon name="keyboard" size={18} /></button>
            <span aria-label="Loading drawing status" className="my-2 h-2.5 w-2.5 rounded-full bg-[var(--text-muted)] opacity-40" />
            <button type="button" aria-label="History" onClick={() => updateOpeningChrome(walkthroughId, { left: state.left === "history" ? null : "history" })} className="flex h-6 w-6 items-center justify-center text-[var(--text-muted)]"><SurveyIcon name="history" size={14} /></button>
            <AccountMenu />
          </div>
        </aside>
        <GlobalWorkspaceRail open={Boolean(state.right)} activeTab={state.right ?? "notes"} onOpenChange={open => { if (!open) updateOpeningChrome(walkthroughId, { right: null }); }} onSelectTab={right => updateOpeningChrome(walkthroughId, { right })} railControls={<OpeningZoomControls />}>
          <div className="relative h-24"><QuietLoading label={undefined} style={undefined} /></div>
        </GlobalWorkspaceRail>
      </div>
    </div></TooltipProvider>
  );
}

function OpeningZoomControls() {
  const button = (label: string, icon: string) => <button key={label} type="button" disabled aria-label={label} className="flex h-6 w-6 items-center justify-center text-[var(--text-muted)] opacity-40"><SurveyIcon name={icon} size={14} /></button>;
  const divider = <div className="my-1 h-px w-6 bg-[var(--border-2)]" />;
  return <div className="flex w-full flex-col items-center gap-1" aria-label="Page controls loading">
    <div className="flex flex-col items-center gap-1">{button("Zoom in", "plus")}<span className="flex h-5 w-[6ch] items-center justify-center text-[10px] text-[var(--text-muted)]">—</span>{button("Zoom out", "minus")}</div>
    {divider}
    <div className="flex flex-col items-center gap-1">{button("Previous page", "chevronUp")}<span className="h-5 text-[10px] text-[var(--text-muted)]">—</span><span className="h-0.5 w-0.5 rounded-full bg-[var(--text-muted)]" /><span className="h-5 text-[10px] text-[var(--text-muted)]">—</span>{button("Next page", "chevronDown")}</div>
    {divider}{button("Fit page", "fitPage")}<button type="button" disabled aria-label="Page grid" className="flex h-7 w-7 items-center justify-center text-[var(--text-muted)] opacity-40"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" /><path d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" stroke="currentColor" strokeWidth="1.5" /></svg></button><button type="button" disabled aria-label="Snapping" className="flex h-7 w-7 items-center justify-center text-[var(--text-muted)] opacity-40"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 3h5v9a2 2 0 0 0 4 0V3h5v9a7 7 0 0 1-14 0V3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><path d="M5 7h5M14 7h5" stroke="currentColor" strokeWidth="1.5" /></svg></button>
  </div>;
}
