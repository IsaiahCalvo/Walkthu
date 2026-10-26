"use client";
import type { ReactNode, Ref } from "react";
import "./toolbar-chrome.css";

// The shared Survey row can render before its motion engine is downloaded.
export function SurveyToolbarMainRow({ left, groups, loadout, extras, history, actions, hostRef, slotRef, ghostRef, shift }: {
  left: ReactNode; groups: ReactNode; loadout: ReactNode; extras: ReactNode; history: ReactNode; actions: ReactNode;
  hostRef?: Ref<HTMLDivElement>; slotRef?: Ref<HTMLDivElement>; ghostRef?: Ref<HTMLDivElement>; shift?: number;
}) {
  return <div ref={hostRef} className="survey-toolbar-main h-9 border-b">
    <div data-undo-redo-controls="true" className="survey-toolbar-history">{history}</div>
    <div data-tool-toolbar="true" className="survey-tool-groups" style={{ left: shift ? -shift : undefined }}>
      <div data-toolbar-left-block="true" className="survey-toolbar-left">{left}<div className="chrome-divider" /></div>
      <div data-toolbar-group-icons="true" className="flex items-center gap-1.5">{groups}</div>
      <div ref={slotRef} data-toolbar-subtools="true" className="survey-toolbar-loadout">{loadout ? <><div className="chrome-divider" />{loadout}</> : null}</div>
      <div ref={ghostRef} data-loadout-ghost-layer="true" aria-hidden="true" className="survey-toolbar-ghost" />
    </div>
    <div data-toolbar-export="true" className="survey-toolbar-actions">{extras}{actions}</div>
  </div>;
}
