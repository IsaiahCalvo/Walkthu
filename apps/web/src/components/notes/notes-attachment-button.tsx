"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ToolButtonTooltip } from "../tool-button-tooltip";
import type { NotesMediaReference } from "@walkthrough/notes-engine";
import { NOTES_MEDIA_ACCEPT, type NotesMediaUploader } from "./notes-media-client";
import styles from "./notes-attachment-button.module.css";

export interface NotesAttachmentButtonProps {
  uploadMedia?: NotesMediaUploader;
  onInsert: (reference: NotesMediaReference, file: File) => boolean;
  active: boolean;
  onBusyChange?: (busy: boolean) => void;
}

export function NotesAttachmentButton({ uploadMedia, onInsert, active, onBusyChange }: NotesAttachmentButtonProps) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const remaining = useRef<File[]>([]);
  const callbacks = useRef({ uploadMedia, onInsert, onBusyChange, active });
  const [authority, setAuthority] = useState({ active, uploadMedia });
  const [open, setOpen] = useState(false);
  const [remainingCount, setRemainingCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [portalRoot, setPortalRoot] = useState<Element | null>(null);
  const [position, setPosition] = useState<CSSProperties>({ visibility: "hidden" });

  if (authority.active !== active || authority.uploadMedia !== uploadMedia) {
    setAuthority({ active, uploadMedia });
    setOpen(false);
    if (authority.uploadMedia !== uploadMedia) { setRemainingCount(0); setError(null); }
  }

  useLayoutEffect(() => {
    if (callbacks.current.uploadMedia !== uploadMedia) remaining.current = [];
    callbacks.current = { uploadMedia, onInsert, onBusyChange, active };
  }, [uploadMedia, onInsert, onBusyChange, active]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      remaining.current = [];
    };
  }, []);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!active || !uploadMedia) controller.current?.abort();
    // A changed upload callback denotes a changed note scope or authority.
    return () => { controller.current?.abort(); };
  }, [active, uploadMedia]);

  useEffect(() => {
    if (!open) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    };
    const pointerdown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !trigger.current?.contains(target) && !popup.current?.contains(target)) close(false);
    };
    document.addEventListener("keydown", keydown, true);
    document.addEventListener("pointerdown", pointerdown, true);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      document.removeEventListener("pointerdown", pointerdown, true);
    };
  }, [open, close]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const button = trigger.current;
      const disclosure = popup.current;
      if (!button) return;
      const destination = button.closest("dialog[data-notes-expanded]") ?? document.body;
      setPortalRoot(current => current === destination ? current : destination);
      const viewport = window.visualViewport;
      const anchor = button.getBoundingClientRect();
      const rail = button.closest("[data-notes-document]")?.getBoundingClientRect();
      const validRail = rail && rail.width > 0 && rail.height > 0 ? rail : null;
      const left = Math.max(viewport?.offsetLeft ?? 0, validRail?.left ?? 0) + 8;
      const top = (viewport?.offsetTop ?? 0) + 8;
      const right = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth), validRail?.right ?? Infinity) - 8;
      const bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) - 8;
      const width = Math.min(280, Math.max(0, right - left));
      const height = disclosure?.getBoundingClientRect().height ?? 160;
      const below = anchor.bottom + 6;
      setPosition({
        position: "fixed", width, maxWidth: width, maxHeight: Math.max(0, bottom - top),
        left: Math.min(Math.max(left, anchor.right - width), right - width),
        top: Math.max(top, below + height <= bottom ? below : anchor.top - height - 6),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [open, portalRoot, busy, error]);

  const run = async () => {
    const upload = callbacks.current.uploadMedia;
    if (!upload || !callbacks.current.active || controller.current || !remaining.current.length) return;
    const pending = new AbortController();
    controller.current = pending;
    setBusy(true);
    setError(null);
    callbacks.current.onBusyChange?.(true);
    let inserted = 0;
    try {
      while (remaining.current.length) {
        const original = remaining.current[0];
        if (pending.signal.aborted) throw new DOMException("Upload cancelled.", "AbortError");
        if (mounted.current) { setFileName(original.name); setProgress(0); }
        const uploaded = await upload(original, pending.signal, percent => {
          if (mounted.current && !pending.signal.aborted && callbacks.current.uploadMedia === upload) setProgress(Math.max(0, Math.min(100, percent)));
        });
        if (pending.signal.aborted || !mounted.current || !callbacks.current.active || callbacks.current.uploadMedia !== upload) {
          await uploaded.discard?.();
          throw new DOMException("Upload cancelled.", "AbortError");
        }
        let accepted = false;
        try { accepted = callbacks.current.onInsert(uploaded.reference, uploaded.file); }
        finally { if (!accepted) await uploaded.discard?.(); }
        if (!accepted) throw new Error("The canvas is not ready. Retry when this note is open.");
        remaining.current.shift();
        setRemainingCount(remaining.current.length);
        inserted++;
        if (mounted.current) setAnnouncement(`${original.name} attached.`);
      }
      if (mounted.current && callbacks.current.uploadMedia === upload) {
        setFileName("");
        setAnnouncement(`${inserted} ${inserted === 1 ? "file" : "files"} attached to Notes.`);
        close(false);
      }
    } catch (failure) {
      if (mounted.current && callbacks.current.uploadMedia === upload) {
        const message = pending.signal.aborted ? "Upload cancelled. You can retry the remaining files."
          : failure instanceof Error ? failure.message : "Could not attach this file. Try again.";
        setError(message);
        setAnnouncement(message);
      }
    } finally {
      if (controller.current === pending) controller.current = null;
      callbacks.current.onBusyChange?.(false);
      if (mounted.current) setBusy(false);
    }
  };

  const chooseFiles = () => { if (!controller.current && active && uploadMedia) input.current?.click(); };
  const toggle = () => {
    if (open) { close(); return; }
    setPortalRoot(trigger.current?.closest("dialog[data-notes-expanded]") ?? document.body);
    setOpen(true);
    if (!busy && !remaining.current.length) chooseFiles();
  };

  return <>
    <ToolButtonTooltip label="Attach image, video or audio" asChild disabled={open} boundarySelector="[data-notes-document]"><button ref={trigger} type="button" className={styles.trigger} aria-label="Attach image, video or audio"
      aria-expanded={open} aria-controls={open ? id : undefined} disabled={!active || !uploadMedia}
      onPointerDown={event => { if (event.pointerType === "mouse" && event.button === 0) event.preventDefault(); }} onClick={toggle}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="m21.4 11.6-8.1 8.1a6 6 0 0 1-8.5-8.5L13.6 2.4a4 4 0 0 1 5.7 5.7l-8.8 8.8a2 2 0 0 1-2.8-2.8l8.1-8.1" />
      </svg>
    </button></ToolButtonTooltip>
    <input ref={input} type="file" className={styles.hidden} accept={NOTES_MEDIA_ACCEPT} multiple aria-label="Choose Notes attachments" tabIndex={-1}
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (!files.length || controller.current) return;
        if (files.length > 20) {
          const message = "Choose up to 20 files at a time.";
          setError(message); setAnnouncement(message); return;
        }
        remaining.current = files;
        setRemainingCount(files.length);
        void run();
      }} />
    <span className={styles.hidden} role="status" aria-live="polite" aria-atomic="true">{announcement}</span>
    {open && portalRoot ? createPortal(<div ref={popup} id={id} role="dialog" aria-label="Notes attachments" className={styles.popup} style={position}>
      <div className={styles.heading}>Attach to Notes</div>
      {busy ? <>
        <div className={styles.file} title={fileName}>{fileName}</div>
        <progress className={styles.progress} max="100" value={progress} aria-label="Attachment upload progress" />
        <div className={styles.detail}>{progress >= 99 ? "Verifying upload…" : `Uploading… ${progress}%`}</div>
      </> : <div className={styles.detail}>Images, video and audio · up to 100 MB each</div>}
      {error ? <div className={styles.error}>{error}</div> : null}
      <div className={styles.actions}>
        {busy ? <button type="button" onClick={() => controller.current?.abort()}>Cancel</button> : <>
          {remainingCount ? <button type="button" onClick={() => { void run(); }}>Retry</button> : null}
          <button type="button" onClick={chooseFiles}>Choose files</button>
          <button type="button" onClick={() => { remaining.current = []; setRemainingCount(0); setError(null); close(); }}>Cancel</button>
        </>}
      </div>
    </div>, portalRoot) : null}
  </>;
}
