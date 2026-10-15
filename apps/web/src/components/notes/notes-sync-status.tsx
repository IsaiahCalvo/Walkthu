"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ToolButtonTooltip } from "../tool-button-tooltip";
import { NOTES_SAVE_LABELS, type NotesSaveState } from "../viewer/pin-layer/notes-save-status";
import styles from "./notes-sync-status.module.css";

export interface NotesSyncStatusProps {
  saveState?: NotesSaveState;
  saveError?: string | null;
  pendingNativeChanges?: boolean;
  readOnly?: boolean;
  onRetrySave?: () => void | Promise<void>;
  active?: boolean;
  className?: string;
}

type SyncPresentation = {
  state: "saved" | "pending" | "saving" | "error" | "readOnly" | "unavailable";
  label: string;
  detail: string;
};

function presentation({ saveState, saveError, pendingNativeChanges, readOnly }: NotesSyncStatusProps): SyncPresentation {
  if (readOnly) return { state: "readOnly", label: "View only", detail: "These notes are read only." };
  if (saveState === "error" || saveError) return {
    state: "error", label: NOTES_SAVE_LABELS.error,
    detail: saveError || "Your changes couldn't be saved. Keep this editor open and try again.",
  };
  if (pendingNativeChanges || saveState === "pending") return {
    state: "pending", label: NOTES_SAVE_LABELS.pending,
    detail: "Your latest changes are waiting to save. Keep this editor open until they are saved.",
  };
  if (saveState === "saving") return {
    state: "saving", label: NOTES_SAVE_LABELS.saving,
    detail: "Your changes are being saved. Keep this editor open until saving finishes.",
  };
  // Only the autosave owner's acknowledgement can turn this indicator green.
  if (saveState === "saved") return { state: "saved", label: NOTES_SAVE_LABELS.saved, detail: "Your notes are up to date." };
  return { state: "unavailable", label: "Save status unavailable", detail: "The save status is not available yet." };
}

/** Survey's dot/spinner disclosure, using Notes' acknowledged autosave state. */
export function NotesSyncStatus({ active = true, className, ...props }: NotesSyncStatusProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const retryInFlight = useRef(false);
  const positionPanel = useRef<(() => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [portalRoot, setPortalRoot] = useState<Element | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryFailure, setRetryFailure] = useState<{ saveState: NotesSaveState | undefined; saveError: string | null | undefined; message: string } | null>(null);
  if (retryFailure && (retryFailure.saveState !== props.saveState || retryFailure.saveError !== props.saveError)) setRetryFailure(null);
  const failure = retryFailure?.saveState === props.saveState && retryFailure?.saveError === props.saveError ? retryFailure?.message : null;
  const view = presentation({ ...props, saveError: failure || props.saveError });
  const expanded = active && open;
  const canRetry = !props.readOnly && props.saveState === "error" && Boolean(props.onRetrySave);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  if (!active && open) setOpen(false);

  const dismiss = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (!expanded || !portalRoot) return;
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const owner = trigger.ownerDocument;
    const ownerWindow = owner.defaultView;
    if (!ownerWindow) return;
    const position = () => {
      const anchor = trigger.getBoundingClientRect();
      const viewport = ownerWindow.visualViewport;
      const rail = trigger.closest("[data-notes-document]")?.getBoundingClientRect();
      const boundary = rail && rail.width > 0 && rail.height > 0 ? rail : null;
      const left = Math.max(viewport?.offsetLeft ?? 0, boundary?.left ?? 0);
      const top = Math.max(viewport?.offsetTop ?? 0, boundary?.top ?? 0);
      const right = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? ownerWindow.innerWidth), boundary?.right ?? Infinity);
      const bottom = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? ownerWindow.innerHeight), boundary?.bottom ?? Infinity);
      panel.style.width = `${Math.min(280, Math.max(0, right - left - 16))}px`;
      panel.style.maxHeight = `${Math.min(256, Math.max(0, bottom - top - 16))}px`;
      const bounds = panel.getBoundingClientRect();
      const below = bottom - anchor.bottom - 14;
      const above = anchor.top - top - 14;
      const upwards = bounds.height > below && above > below;
      const panelTop = upwards ? anchor.top - bounds.height - 6 : anchor.bottom + 6;
      panel.style.left = `${Math.max(left + 8, Math.min(right - bounds.width - 8, anchor.right - bounds.width))}px`;
      panel.style.top = `${Math.max(top + 8, Math.min(bottom - bounds.height - 8, panelTop))}px`;
      panel.style.visibility = "visible";
    };
    positionPanel.current = position;
    position();
    panel.focus({ preventScroll: true });
    const dialog = trigger.closest("dialog");
    const observer = new MutationObserver(position);
    if (dialog) observer.observe(dialog, { attributes: true, attributeFilter: ["data-notes-expanded", "open"] });
    const resizeObserver = ownerWindow.ResizeObserver ? new ownerWindow.ResizeObserver(position) : null;
    resizeObserver?.observe(trigger);
    const rail = trigger.closest("[data-notes-document]");
    if (rail) resizeObserver?.observe(rail);
    ownerWindow.addEventListener("resize", position);
    ownerWindow.addEventListener("scroll", position, { capture: true, passive: true });
    ownerWindow.visualViewport?.addEventListener("resize", position);
    ownerWindow.visualViewport?.addEventListener("scroll", position);
    return () => {
      positionPanel.current = null;
      observer.disconnect();
      resizeObserver?.disconnect();
      ownerWindow.removeEventListener("resize", position);
      ownerWindow.removeEventListener("scroll", position, true);
      ownerWindow.visualViewport?.removeEventListener("resize", position);
      ownerWindow.visualViewport?.removeEventListener("scroll", position);
    };
  }, [expanded, portalRoot]);

  useLayoutEffect(() => {
    positionPanel.current?.();
    const panel = panelRef.current;
    if (expanded && !canRetry && panel && panel.ownerDocument.activeElement === panel.ownerDocument.body) panel.focus({ preventScroll: true });
  }, [view.label, view.detail, canRetry, retrying, expanded]);

  useEffect(() => {
    if (!expanded) return;
    const owner = triggerRef.current?.ownerDocument;
    if (!owner) return;
    const outside = (event: Event) => {
      const target = event.target as Node | null;
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setOpen(false);
        // Restore a dismissed panel's focus; pointer targets can then receive
        // their normal browser focus without being overridden after the click.
        if (event.type === "pointerdown" && panelRef.current?.contains(owner.activeElement)) triggerRef.current?.focus({ preventScroll: true });
      }
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    owner.addEventListener("pointerdown", outside, true);
    owner.addEventListener("focusin", outside);
    owner.addEventListener("keydown", escape, true);
    return () => {
      owner.removeEventListener("pointerdown", outside, true);
      owner.removeEventListener("focusin", outside);
      owner.removeEventListener("keydown", escape, true);
    };
  }, [expanded]);

  const retry = async () => {
    if (!canRetry || !props.onRetrySave || retryInFlight.current) return;
    retryInFlight.current = true;
    setRetrying(true);
    setRetryFailure(null);
    try {
      await props.onRetrySave();
    } catch (cause) {
      if (mounted.current) setRetryFailure({ saveState: props.saveState, saveError: props.saveError,
        message: cause instanceof Error ? cause.message : "Your changes couldn't be saved. Keep this editor open and try again." });
    } finally {
      retryInFlight.current = false;
      if (mounted.current) setRetrying(false);
    }
  };

  return <div className={`${styles.root} ${className ?? ""}`} data-notes-sync-state={view.state} data-notes-shortcut-scope>
    <ToolButtonTooltip label={view.label} asChild disabled={expanded} boundarySelector="[data-notes-document]"><button ref={triggerRef} type="button" className={styles.trigger}
      aria-label={`Notes sync status: ${view.label}. Show details.`} aria-haspopup="dialog" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
      onClick={event => {
        if (expanded) dismiss(true);
        else {
          // A portal inside the native Notes dialog stays in its modal top layer.
          setPortalRoot(event.currentTarget.closest("dialog") ?? event.currentTarget.ownerDocument.body);
          setOpen(true);
        }
      }}>
      {view.state === "readOnly" ? <svg className={styles.lock} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
        : <span className={`${styles.dot} ${view.state === "saving" || view.state === "pending" ? styles.pending : ""}`} aria-hidden="true" />}
    </button></ToolButtonTooltip>
    <span role="status" aria-live="polite" aria-atomic="true" className={styles.srOnly}>{view.state !== "error" ? `${view.label}. ${view.detail}` : ""}</span>
    {view.state === "error" ? <span role="alert" aria-atomic="true" className={styles.srOnly}>{view.label}. {view.detail}</span> : null}
    {expanded && portalRoot ? createPortal(<div id={id} ref={panelRef} role="dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-detail`}
      className={styles.panel} tabIndex={-1} data-notes-shortcut-scope style={{ visibility: "hidden" }}>
      <div className={styles.panelHeader}><strong id={`${id}-title`}><span className={styles.srOnly}>Notes sync details: </span>{view.label}</strong><button type="button" className={styles.close} aria-label="Close sync details" onClick={() => dismiss(true)}><span aria-hidden="true">×</span></button></div>
      <p id={`${id}-detail`} className={styles.detail}>{view.detail}</p>
      {canRetry ? <button type="button" className={styles.retry} disabled={retrying} onClick={() => void retry()}>{retrying ? "Retrying…" : "Retry save"}</button> : null}
    </div>, portalRoot) : null}
  </div>;
}
