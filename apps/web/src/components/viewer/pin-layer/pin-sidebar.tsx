"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { TipTapEditor } from "./tiptap-editor";
import { createImageUploadHandler } from "./tiptap-image-upload";
import { POPUP_BTN_GHOST_CLASS } from "./popup-styles";
import {
  SIDEBAR_OUTER_CLASS,
  SIDEBAR_OPEN_CLASS,
  SIDEBAR_CLOSED_CLASS,
  SIDEBAR_HEAD_CLASS,
  SIDEBAR_TITLE_INPUT_CLASS,
  SIDEBAR_HEAD_BTN_CLASS,
  SIDEBAR_BODY_CLASS,
  SIDEBAR_SECTION_CLASS,
  SIDEBAR_SECTION_EYEBROW_CLASS,
} from "./pin-sidebar-styles";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import {
  getSignedReadUrlForMediaAssetAction,
  updateNodeAction,
  upsertNodeNotesAction,
} from "@/app/actions";
import { uploadPinMedia } from "@/lib/pin-media";
import { TIPTAP_EDITOR_FULL_MIN_H } from "./tiptap-editor-styles";
import { MediaCarousel } from "./media-carousel";
import { AudioCarousel } from "./audio-carousel";
import { MediaLightbox } from "./media-lightbox";
import { isNotesEmpty } from "./smart-delete-behavior";
import type { PendingMediaUpload, PinLayerAction, ToolbarLoadout } from "./pin-state";
import type {
  NodeRecord,
  NoteRecord,
  MediaRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
} from "@/lib/walkthroughs";
import { AudioRangeControls } from "./audio-range-controls";

const NOTES_DEBOUNCE_MS = 750;
const MAX_MEDIA_FILES = 10; // UI-SPEC default: max-files-at-once 10

export type PinSidebarProps = {
  walkthroughId: string;
  open: boolean;
  node: NodeRecord | null;
  notes: NoteRecord | null;
  /** Per-pin photo + video assets — renders MEDIA carousel when non-empty (D-29). */
  nodeMedia: MediaRecord[];
  pendingMediaUploads?: ReadonlyArray<PendingMediaUpload>;
  /** Per-pin audio assets — renders AUDIO carousel when non-empty (D-29). */
  nodeAudio: MediaRecord[];
  dispatch: Dispatch<PinLayerAction>;
  // Phase 03.5-03 (D-11): toolbar loadout state from pinReducer; piped to TipTapEditor
  // → TipTapToolbar so the auto-swap effect (cursor-in-cell) and Done dispatch work.
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  // Phase 5 Plan 02 — playback / range state for the Audio section.
  activeRecording?: AudioRecordingRecord | null;
  latestCompletedRecording?: AudioRecordingRecord | null;
  audioRanges?: ReadonlyArray<AudioRangeRecord>;
  playbackSeekRef?: React.MutableRefObject<((nodeId: string) => void) | null>;
  portalRootId?: string;
};

export function PinSidebar({
  walkthroughId,
  open,
  node,
  notes,
  nodeMedia,
  pendingMediaUploads = [],
  nodeAudio,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  activeRecording = null,
  latestCompletedRecording = null,
  audioRanges = [],
  playbackSeekRef,
  portalRootId = "viewer-pin-sidebar-root",
}: PinSidebarProps) {
  // Render the panel always (so the slide-out animation plays); inner content
  // only renders when `open` is true and `node` is non-null (avoids stale flash on close).
  const showInner = open && node !== null;

  const titleKey = node ? draftKey.node(walkthroughId, node.id, "title") : null;
  const notesKey = node ? draftKey.node(walkthroughId, node.id, "notes") : null;

  // React-19 idiomatic prop sync: track last-seen nodeId and reset local state when it changes.
  const [lastSeenNodeId, setLastSeenNodeId] = useState<string | null>(node?.id ?? null);
  const [titleVal, setTitleVal] = useState<string>(node?.title ?? "");
  const [notesContent, setNotesContent] = useState<string | null>(
    node ? (readDraft(draftKey.node(walkthroughId, node?.id ?? "", "notes")) ?? notes?.text ?? null) : null
  );
  const noteCountedRef = useRef(!isNotesEmpty(notesContent));

  // 03.5-09g: lightbox state — reused on every nodeId; reset on node change.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const currentNodeId = node?.id ?? null;
  if (currentNodeId !== lastSeenNodeId) {
    // Flush state for the new node without a render cycle via "derived state from props" pattern.
    setLastSeenNodeId(currentNodeId);
    setTitleVal(node?.title ?? "");
    setNotesContent(
      node
        ? (readDraft(draftKey.node(walkthroughId, node.id, "notes")) ?? notes?.text ?? null)
        : null
    );
    noteCountedRef.current = !isNotesEmpty(
      node ? (readDraft(draftKey.node(walkthroughId, node.id, "notes")) ?? notes?.text ?? null) : null,
    );
  }

  const [, startTitleSave] = useTransition();
  const [, startNotesSave] = useTransition();

  // Notes auto-save with 750ms debounce (D-38 / UI-SPEC auto-save debounce).
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hidden file input ref for Add media (D-26).
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Phase 03.5-04 (D-14): editor-flavor image upload handler. Same factory as
  // popup.tsx; closes over the current node's id (no-op when node is null).
  const handlerNodeId = node?.id ?? null;
  const imageUploadHandler = useMemo(
    () =>
      handlerNodeId
        ? createImageUploadHandler({ walkthroughId, nodeId: handlerNodeId })
        : undefined,
    [handlerNodeId, walkthroughId],
  );

  function handleTitleBlur() {
    if (!node || !titleKey) return;
    const trimmed = titleVal.trim();
    if (trimmed === node.title.trim()) {
      clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      setTitleVal(node.title);
      clearDraft(titleKey);
      return;
    }
    startTitleSave(async () => {
      const result = await updateNodeAction({ nodeId: node.id, title: trimmed });
      if (result.ok) {
        clearDraft(titleKey);
        window.dispatchEvent(
          new CustomEvent("walkthrough.node.updated", {
            detail: { walkthroughId, nodeId: node.id, fields: { title: trimmed } },
          })
        );
      } else {
        setTitleVal(node.title);
      }
    });
  }

  function handleNotesChange(json: string) {
    if (!node || !notesKey) return;
    const hasNotesNow = !isNotesEmpty(json);
    if (hasNotesNow !== noteCountedRef.current) {
      noteCountedRef.current = hasNotesNow;
      window.dispatchEvent(
        new CustomEvent("walkthrough.notes.changed", {
          detail: { walkthroughId, scope: "node", id: node.id, delta: hasNotesNow ? 1 : -1 },
        }),
      );
    }
    setNotesContent(json);
    writeDraft(notesKey, json);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      startNotesSave(async () => {
        const result = await upsertNodeNotesAction({ nodeId: node.id, text: json });
        if (result.ok) {
          clearDraft(notesKey);
          window.dispatchEvent(
            new CustomEvent("walkthrough.notes.saved", {
              detail: { walkthroughId, scope: "node", id: node.id },
            })
          );
        }
      });
    }, NOTES_DEBOUNCE_MS);
  }

  function startUpload(localId: string, file: File, kind: "photo" | "video") {
    if (!node) return;
    void (async () => {
      const result = await uploadPinMedia({ nodeId: node.id, file });
      if (!result.ok) {
        dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: node.id, localId, error: result.reason });
        window.dispatchEvent(
          new CustomEvent("walkthrough.media.failed", {
            detail: { walkthroughId, nodeId: node.id, localId, kind, counted: true },
          }),
        );
        return;
      }
      const urlRes = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.mediaAssetId,
      });
      if (!urlRes.ok) {
        dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: node.id, localId, error: urlRes.reason });
        window.dispatchEvent(
          new CustomEvent("walkthrough.media.failed", {
            detail: { walkthroughId, nodeId: node.id, localId, kind, counted: true },
          }),
        );
        return;
      }
      dispatch({
        type: "MEDIA_UPLOAD_CONFIRMED",
        pinId: node.id,
        localId,
        record: {
          id: result.mediaAssetId,
          kind,
          node_id: node.id,
          captured_at_ms: Date.now(),
          storage_path: "",
          created_during_recording_id: result.createdDuringRecordingId,
          createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
          signedUrl: urlRes.signedReadUrl,
        },
      });
    })();
  }

  // Add media file picker handler (D-26) — same as popup but sidebar uses thumbSize="full".
  function onFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    if (!node) return;
    const files = Array.from(e.target.files ?? []).slice(0, MAX_MEDIA_FILES);
    e.target.value = "";
    for (const file of files) {
      const localId = `sidebar-${node.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const kind = file.type.startsWith("video/") ? "video" : "photo";
      window.dispatchEvent(
        new CustomEvent("walkthrough.media.started", {
          detail: { walkthroughId, nodeId: node.id, localId, kind },
        }),
      );
      dispatch({
        type: "MEDIA_UPLOAD_STARTED",
        pinId: node.id,
        upload: { localId, fileName: file.name, kind, status: "uploading", file },
      });
      startUpload(localId, file, kind);
    }
  }

  // Cleanup debounce timer on unmount.
  useEffect(() => () => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
  }, []);

  // 03.5-09 polish: portal to #viewer-pin-sidebar-root (sibling of the canvas
  // viewport, NOT document.body) so the sidebar inherits the canvas viewport's
  // vertical bounds and never extends over the top header bar. Mirrors the
  // notes-drawer portal-to-rail-root pattern.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    queueMicrotask(() => {
      setPortalTarget(document.getElementById(portalRootId));
    });
  }, [portalRootId]);

  // 03.5-09 polish: drive --pin-sidebar-width on document.documentElement so
  // the canvas viewport (right-[calc(max(--notes-rail-width,--pin-sidebar-width)
  // + 1rem)]) and zoom-controls reflow when the sidebar opens, mirroring how
  // notes-drawer pushes the canvas via --notes-rail-width.
  useEffect(() => {
    if (open) {
      document.documentElement.style.setProperty("--pin-sidebar-width", "380px");
    } else {
      document.documentElement.style.removeProperty("--pin-sidebar-width");
    }
    return () => {
      document.documentElement.style.removeProperty("--pin-sidebar-width");
    };
  }, [open]);

  if (!portalTarget) return null;
  return createPortal(
    <aside
      data-testid="pin-sidebar"
      data-open={open}
      className={`${SIDEBAR_OUTER_CLASS} ${open ? SIDEBAR_OPEN_CLASS : SIDEBAR_CLOSED_CLASS}`}
      aria-hidden={!open}
    >
      {showInner && node && (
        <>
          <header className={SIDEBAR_HEAD_CLASS}>
            <input
              data-testid="sidebar-title"
              value={titleVal}
              onChange={(e) => {
                const v = e.target.value;
                setTitleVal(v);
                if (titleKey) writeDraft(titleKey, v);
                // 03.5-09 polish: keep optimisticTitles in sync so sidebar→
                // close→popup-reopen reflects the latest typed title
                // before the server round-trip lands. node is non-null
                // here because we're inside `showInner && node && (…)`.
                if (node) dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: node.id, title: v });
              }}
              onBlur={handleTitleBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
              }}
              placeholder="Untitled node"
              aria-label="Pin title"
              className={SIDEBAR_TITLE_INPUT_CLASS}
            />

            {/* × close: D-24 — dispatches SIDEBAR_CLOSED + POPUP_OPENED so the
                user lands back on the compact popup. Overrides Phase 03 POP-05
                (which had × close without auto-reopening). The ⇲ collapse-to-popup
                button that used to sit between the title and × is removed (D-23). */}
            <button
              type="button"
              aria-label="Close sidebar"
              title="Close"
              onClick={() => {
                dispatch({ type: "SIDEBAR_CLOSED" });
                dispatch({ type: "POPUP_OPENED", pinId: node.id });
              }}
              className={SIDEBAR_HEAD_BTN_CLASS}
            >
              ×
            </button>
          </header>

          <div className={SIDEBAR_BODY_CLASS}>
            {/* ── Add media button (persistent per D-24) ── */}
            <button
              type="button"
              className={POPUP_BTN_GHOST_CLASS}
              onClick={() => fileInputRef.current?.click()}
            >
              Add media
            </button>
            {/* Hidden file input — accept image/* + video/*, multi-select up to 10 */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={onFilesSelected}
              className="hidden"
              aria-hidden
            />

            {/* MEDIA section — D-29: only render when items exist; thumbSize="full" = 80×80px */}
            {(nodeMedia.length > 0 || pendingMediaUploads.length > 0) && (
              <section className={SIDEBAR_SECTION_CLASS}>
                <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>MEDIA</h3>
                <MediaCarousel
                  items={nodeMedia}
                  thumbSize="full"
                  pendingUploads={pendingMediaUploads}
                  onItemClick={(idx) => setLightboxIndex(idx)}
                  onDeleted={(mediaId) =>
                    node && dispatch({
                      type: "MEDIA_DELETED",
                      pinId: node.id,
                      mediaId,
                    })
                  }
                />
              </section>
            )}

            {/* ── Add audio button (persistent per D-24) ── */}
            <button
              type="button"
              className={POPUP_BTN_GHOST_CLASS}
              onClick={() => dispatch({ type: "AUDIO_MODAL_OPENED", pinId: node.id })}
            >
              Add audio
            </button>

            {/* AUDIO section — D-29: only render when items exist */}
            {nodeAudio.length > 0 && (
              <section className={SIDEBAR_SECTION_CLASS}>
                <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>AUDIO</h3>
                <AudioCarousel
                  items={nodeAudio}
                  onDeleted={(audioId) =>
                    node && dispatch({
                      type: "MEDIA_DELETED",
                      pinId: node.id,
                      mediaId: audioId,
                    })
                  }
                />
              </section>
            )}

            {/* Phase 5 Plan 02 — per-node range marking + chips. Always
                rendered (controls itself decide whether to show empty hint
                vs Mark/End vs chip list) so users have a discoverable
                affordance even before any per-pin attached audio exists. */}
            <section className={SIDEBAR_SECTION_CLASS}>
              <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>WALKTHROUGH AUDIO RANGE</h3>
              <AudioRangeControls
                nodeId={node.id}
                activeRecording={activeRecording}
                latestCompletedRecording={latestCompletedRecording}
                audioRanges={audioRanges}
                onSeekToMs={() => playbackSeekRef?.current?.(node.id)}
              />
            </section>

            {/* Notes section — full TipTap toolbar (D-30 / D-31).
                Section ordering per UI-SPEC: MEDIA → AUDIO → NOTES. */}
            <section className={SIDEBAR_SECTION_CLASS}>
              <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>NOTES</h3>
              <div className={TIPTAP_EDITOR_FULL_MIN_H}>
                <TipTapEditor
                  content={notesContent}
                  placeholder="Type notes for this pin…"
                  density="full"
                  onChange={handleNotesChange}
                  toolbarLoadout={toolbarLoadout}
                  toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                  dispatch={dispatch}
                  imageUploadHandler={imageUploadHandler}
                />
              </div>
            </section>
          </div>
        </>
      )}
      <MediaLightbox
        open={lightboxIndex !== null}
        items={nodeMedia}
        initialIndex={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
    </aside>,
    portalTarget,
  );
}
