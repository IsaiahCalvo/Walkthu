"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { SurveyIcon } from "./survey/SurveyIcon";
import { useTooltip } from "./survey/tabs/Tooltip";
import "./rail-panel-chrome.css";

// Adapted from Survey PDFSidebar.jsx: retain the closing panel for its 200ms
// transform, then release its width once. No per-frame layout updates.
export function useRailPanelMotion(open: boolean) {
  const [leaving, setLeaving] = useState(false);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open) {
      wasOpen.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Mirrors Survey's before-paint close/open motion state.
      setLeaving(false);
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    setLeaving(true);
    const timer = window.setTimeout(() => setLeaving(false), 200);
    return () => window.clearTimeout(timer);
  }, [open]);
  return { leaving, layoutOpen: open || leaving };
}

export function RailPanelHeader({ title, onClose, actionsRef, children }: {
  title: string;
  onClose: (fromKeyboard: boolean) => void;
  actionsRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
}) {
  const tip = useTooltip();
  return <div className="viewer-rail-head">
    <h2 className="viewer-rail-title">{title}</h2>
    <div ref={actionsRef} className="viewer-rail-head-actions">{children}</div>
    <span className="viewer-rail-head-fill" aria-hidden="true" />
    <button type="button" {...tip("Close", "below")} aria-label={`Close ${title}`} className="viewer-rail-close" onClick={event => onClose(event.detail === 0)}>
      <SurveyIcon name="close" size={14} />
    </button>
  </div>;
}
