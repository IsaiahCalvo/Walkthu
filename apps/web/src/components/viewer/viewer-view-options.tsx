"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import PageGridToggle, { PageGridGlyph } from "./survey/view-options/components/PageGridToggle";
import SnappingToggle, { SnappingGlyph, snappingLabel, useSnappingShortcut } from "./survey/view-options/components/SnappingToggle";
import { useViewerActiveState } from "./viewer-active-state";
import { useTooltip } from "./survey/tabs/Tooltip";

const subscribeHydration = () => () => {};

export function ViewerViewOptions() {
  const tip = useTooltip();
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const [status, setStatus] = useState("");
  useSnappingShortcut(useViewerActiveState().isActive);
  useEffect(() => {
    const onStatus = (event: Event) => setStatus(String((event as CustomEvent).detail));
    window.addEventListener("survey:view-options-status", onStatus);
    return () => window.removeEventListener("survey:view-options-status", onStatus);
  }, []);
  const buttonClass = "flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]";
  if (!hydrated) return null;
  return <>
    <PageGridToggle render={({ on, toggle }) => <button type="button" onClick={toggle} aria-label="Page grid" aria-pressed={on} data-page-grid-toggle="true" {...tip(on ? "Hide page grid" : "Show page grid", "left")} className={buttonClass}><PageGridGlyph /></button>} />
    <SnappingToggle render={({ on, toggle }) => <button type="button" onClick={toggle} aria-label="Snapping" aria-pressed={on} data-snapping-toggle="true" {...tip(snappingLabel(on), "left")} className={buttonClass}><SnappingGlyph off={!on} /></button>} />
    <span className="sr-only" role="status">{status}</span>
  </>;
}
