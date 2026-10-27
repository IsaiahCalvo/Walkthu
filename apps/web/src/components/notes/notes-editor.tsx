"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { NotesEngineSession, NotesEngineState } from "@walkthrough/notes-engine";
import { notesDocumentPlainText, parseNotesDocument } from "@walkthrough/shared";
import { ToolButtonTooltip } from "../tool-button-tooltip";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { useIsReadonly } from "../viewer/viewer-mode";
import { useViewerActiveState } from "../viewer/viewer-active-state";
import type { TipTapEditorProps } from "../viewer/pin-layer/tiptap-editor";
import type { NotesSaveState } from "../viewer/pin-layer/notes-save-status";
import { loadNotesEngine } from "./load-notes-engine";
import { useNotesSourceReady } from "./notes-source-state";
import { useNotesKeyboardExpansion } from "./use-notes-keyboard-expansion";
import { NotesSelectionToolbar, NotesToolbar, NotesToolbarControls } from "./notes-toolbar";
import { NotesSyncStatus } from "./notes-sync-status";
import { NotesAttachmentButton } from "./notes-attachment-button";
import { useNotesMedia, type NotesMediaScope } from "./notes-media-context";
import styles from "./notes-editor.module.css";

export interface NotesEditorProps extends TipTapEditorProps {
  mediaScope?: NotesMediaScope;
  documentId?: string | null;
  scopeLabel?: string;
  saveState?: NotesSaveState;
  saveError?: string | null;
  onRetrySave?: () => void | Promise<void>;
  onFlushSave?: () => void | Promise<void>;
  readOnly?: boolean;
  /** Hidden rail tabs retain their sheet, history and viewport. */
  active?: boolean;
}

function downloadOriginal(content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "walkthru-original-note.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** One infinite sheet inside the existing Notes flows. */
export function NotesEditor(props: NotesEditorProps) {
  const { onChange: changeNotes } = props;
  const contextReadonly = useIsReadonly();
  const viewer = useViewerActiveState();
  const sourceReady = useNotesSourceReady();
  const active = props.active !== false && (viewer.walkthroughId === null || viewer.isActive);
  const readOnly = contextReadonly || props.readOnly === true;
  const canMutate = useRef(!readOnly);
  useLayoutEffect(() => { canMutate.current = !readOnly; }, [readOnly]);
  const handleChange = useCallback((next: string) => {
    if (canMutate.current) changeNotes(next);
  }, [changeNotes]);
  const generatedId = useId();
  const documentId = `${readOnly ? "readonly" : "edit"}:${props.documentId ?? `notes-${generatedId}`}`;
  if (!sourceReady && !props.content) return <section className={styles.root} aria-label="Notes editor" data-notes-shortcut-scope>
    <div role="status" className={styles.loading}>Loading saved notes…</div>
  </section>;
  // Editor history is scoped to the document and authorization mode.
  return <NotesEditorSurface key={documentId} {...props} active={active} onChange={handleChange} documentId={documentId} readOnly={readOnly} />;
}

function NotesEditorSurface(props: NotesEditorProps & { documentId: string; readOnly: boolean }) {
  const { documentId, readOnly, active: isActive = true } = props;
  const { loadMedia, uploadMedia } = useNotesMedia({scope:props.mediaScope,readOnly});
  const [attaching,setAttaching] = useState(false);
  const parsed = useMemo(() => parseNotesDocument(props.content), [props.content]);
  const preview = useMemo(() => parsed.kind === "canvas" ? parsed.document.summary.text : notesDocumentPlainText(props.content), [parsed, props.content]);
  const [manuallyExpanded, setExpanded] = useState(false);
  const [state, setState] = useState<NotesEngineState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const [editorRoot, setEditorRoot] = useState<HTMLDivElement | null>(null);
  const { expanded: keyboardExpanded, dismiss: dismissKeyboard, restoreEditingFocus } = useNotesKeyboardExpansion(editorRoot, isActive && !readOnly);
  const expanded = manuallyExpanded || keyboardExpanded;
  const host = useRef<HTMLDivElement>(null);
  const attachHost = useCallback((element: HTMLDivElement | null) => {
    host.current = element;
    setEditorRoot(element);
  }, []);
  const dialog = useRef<HTMLDialogElement>(null);
  const session = useRef<NotesEngineSession | null>(null);
  const content = useRef(props.content);
  const onChange = useRef(props.onChange);
  const onFocus = useRef(props.onFocus);
  const onFlushSave = useRef(props.onFlushSave);
  const lastEmitted = useRef<string | null>(null);
  const activeRef = useRef(isActive);
  const expandTrigger = useRef<HTMLButtonElement>(null);
  const launcherTrigger = useRef<HTMLButtonElement>(null);
  const expandedFrom = useRef<"header" | "launcher">("header");
  const compact = props.density === "compact" && !expanded;
  const useEngine = parsed.kind === "empty" || parsed.kind === "canvas";
  const mountedEditor = useEngine && !compact;
  if (!isActive && expanded) setExpanded(false);
  useLayoutEffect(() => {
    content.current = props.content;
    onChange.current = props.onChange;
    onFocus.current = props.onFocus;
    onFlushSave.current = props.onFlushSave;
    activeRef.current = isActive;
  }, [props.content, props.onChange, props.onFocus, props.onFlushSave, isActive]);

  useEffect(() => () => { if (!readOnly) void onFlushSave.current?.(); }, [readOnly]);

  const close = useCallback(() => {
    session.current?.flush?.();
    if (!readOnly) void onFlushSave.current?.();
    dismissKeyboard();
    setExpanded(false);
    requestAnimationFrame(() => {
      const trigger = expandedFrom.current === "launcher" ? launcherTrigger.current : expandTrigger.current;
      trigger?.focus({ preventScroll: true });
    });
  }, [readOnly, dismissKeyboard]);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    // The same host enters the browser's modal top layer. Native text, tool,
    // selection and history stay mounted while its viewport grows or shrinks.
    const focused = element.ownerDocument.activeElement;
    const selection = element.ownerDocument.getSelection();
    const range = selection?.rangeCount && host.current?.contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange() : null;
    if (element.open) element.close();
    if (expanded) element.showModal();
    else element.show();
    if ((expanded || restoreEditingFocus.current) && focused instanceof HTMLElement && host.current?.contains(focused)) {
      focused.focus({ preventScroll: true });
      if (range) { selection?.removeAllRanges(); selection?.addRange(range); }
    }
  }, [expanded, restoreEditingFocus]);

  useEffect(() => {
    session.current?.setActive?.(isActive);
    if (!isActive) {
      // Suspending delivers pending native bytes before the queue is flushed.
      if (!readOnly) void onFlushSave.current?.();
    }
  }, [isActive, readOnly, sessionGeneration]);

  useEffect(() => {
    if (!mountedEditor || !host.current) return;
    let active = true;
    let editor: NotesEngineSession | null = null;
    const stopFlush = readOnly ? undefined : addWalkthroughEventListener("walkthrough.notes.flush-requested", (event) => {
      if (event.detail.keys.some(key => documentId === `edit:${key}`)) editor?.flush?.();
    });
    void loadNotesEngine().then(async (factory) => {
      if (!active || !host.current) return;
      const incoming = content.current;
      editor = await factory.create({
        host: host.current,
        id: documentId,
        content: incoming,
        mode: "canvas",
        readOnly,
        loadMedia,
        onChange: (next) => {
          if (!active || readOnly) return;
          lastEmitted.current = next;
          onChange.current(next);
        },
        onState: (next) => { if (active && editor) setState(next); },
        onError: (cause) => { if (active) setError(cause.message); },
      });
      if (!active) { editor.dispose(); return; }
      session.current = editor;
      editor.setActive?.(activeRef.current);
      setSessionGeneration((generation) => generation + 1);
      setState(editor.getState());
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Couldn't open Notes. Your content is unchanged.");
    });
    return () => {
      // Dispose emits final native bytes before the callback is deactivated.
      // Flush autosave after those bytes, including closes within its debounce.
      stopFlush?.();
      editor?.dispose();
      active = false;
      if (session.current === editor) session.current = null;
      if (!readOnly) void onFlushSave.current?.();
    };
  }, [mountedEditor, documentId, readOnly, attempt, loadMedia]);

  useEffect(() => {
    const editor = session.current;
    if (!editor || props.content === lastEmitted.current || !props.content) return;
    if (parsed.kind !== "canvas") return;
    if (editor.getContent() === props.content) return;
    void editor.applyContent(props.content).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : "Couldn't synchronize Notes. Your edits are still here.");
    });
  }, [props.content, parsed.kind, state?.mode, sessionGeneration]);

  useEffect(() => {
    if (isActive && props.focusRequestId && props.focusRequestId > 0) session.current?.focus();
  }, [props.focusRequestId, mountedEditor, sessionGeneration, isActive]);

  const surface = <section className={`${styles.root} ${expanded ? styles.expanded : ""}`} aria-label="Notes editor" data-notes-document={documentId} data-notes-shortcut-scope>
    <header className={styles.header}>
      <span className={styles.srOnly}>{props.scopeLabel ?? "Notes"}</span>
      {state && !compact && useEngine ? <NotesToolbarControls state={state} compactZoom className={styles.headerControls}
        onUndo={() => session.current?.undo()} onRedo={() => session.current?.redo()}
        onZoom={(zoom) => session.current?.zoomTo(zoom)} onFit={() => session.current?.fit()}
        onHome={() => session.current?.home?.()} /> : null}
      <div className={styles.headerActions}>
        {!readOnly && state && !compact && <NotesAttachmentButton uploadMedia={uploadMedia} active={isActive}
          onBusyChange={setAttaching} onInsert={(reference,file)=>session.current?.insertMedia?.(reference,file) ?? false} />}
        <NotesSyncStatus saveState={props.saveState} saveError={props.saveError}
          pendingNativeChanges={state?.pendingNativeChanges || attaching} readOnly={readOnly}
          onRetrySave={props.onRetrySave} active={isActive} />
        <ToolButtonTooltip label={expanded ? "Close expanded Notes" : "Expand Notes"} asChild boundarySelector="[data-notes-document]"><button ref={expanded ? undefined : expandTrigger} type="button" className={styles.iconButton} aria-label={expanded ? "Close expanded Notes" : "Expand Notes"}
          onPointerDown={(event) => { if (event.pointerType === "mouse") event.preventDefault(); }}
          onClick={expanded ? close : () => { expandedFrom.current = "header"; setExpanded(true); }}>{expanded ? "✕" : "⤢"}</button></ToolButtonTooltip>
      </div>
    </header>
    {compact ? <button ref={launcherTrigger} type="button" className={styles.launcher} onClick={() => { expandedFrom.current = "launcher"; setExpanded(true); }} aria-label="Open Notes editor">
      <span>{preview || (parsed.kind === "canvas" ? "Canvas notes" : props.placeholder)}</span><span className={styles.launchLabel}>{readOnly ? "View notes" : "Open notes"}</span>
    </button> : !useEngine ? <div role="alert" className={styles.error}>
      <p>{"reason" in parsed ? parsed.reason : "This note uses the older Notes format."} {parsed.kind === "legacy" ? "Start a new sheet to use the canvas." : "The original content is preserved."}</p>
      {props.content && <button type="button" onClick={() => downloadOriginal(props.content!)}>Download original note</button>}
      {parsed.kind === "legacy" && !readOnly && <button type="button" onClick={() => props.onChange("")}>Start a new sheet</button>}
    </div> : <>
      {state && <>
        {!readOnly && <NotesToolbar state={state} onTool={(tool, subTool) => session.current?.setTool(tool, subTool)}
          onStyle={(patch) => session.current?.setStyle(patch)} onCommand={(command, args) => { session.current?.execute(command, args); }} />}
      </>}
      {!state && !error && <div role="status" className={styles.loading}>Opening Notes…</div>}
      {error && <div role="alert" className={styles.error}><span>{error}</span><button type="button" onClick={() => { setError(null); setState(null); setAttempt(attempt + 1); }}>Retry editor</button></div>}
      <div className={styles.hostShell} data-tool={state?.tool}>
        <div ref={attachHost} className={styles.host} data-notes-engine-host onFocusCapture={() => onFocus.current?.()} />
      </div>
      {state && isActive && !readOnly && <NotesSelectionToolbar state={state} editorRoot={editorRoot} onCommand={(command, args) => session.current?.execute(command, args)} />}
    </>}
  </section>;

  return <dialog ref={dialog} className={expanded ? `${styles.dialog} ${keyboardExpanded ? styles.keyboardDialog : ""}` : styles.inlineDialog}
    role={expanded ? "dialog" : "presentation"} aria-label={expanded ? "Expanded Notes" : undefined}
    data-notes-expanded={expanded || undefined} data-notes-shortcut-scope
    onCancel={(event) => { event.preventDefault(); close(); }}>{surface}</dialog>;
}
