"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type Dispatch } from "react";
import {
  useFloating,
  autoUpdate,
  arrow,
  offset,
  flip,
  FloatingPortal,
  FloatingArrow,
} from "@floating-ui/react";
import {
  POPUP_CARD_CLASS,
  POPUP_CARD_STAGE_CLASS,
  POPUP_BODY_CLASS,
  POPUP_BTN_GHOST_CLASS,
  POPUP_SECTION_CLASS,
  POPUP_SECTION_EYEBROW_CLASS,
  POPUP_TAIL_FILL,
  POPUP_TAIL_STROKE,
  POPUP_PILL_HEAD_CLASS,
  POPUP_PILL_PLUS_BTN_CLASS,
  POPUP_TITLE_INPUT_CLASS,
} from "./popup-styles";
import { PopupHeader } from "./popup-header";
import { PopupIconRow, NotesIcon, AudioIcon, MediaIcon } from "./popup-icon-row";
import { TipTapEditor } from "./tiptap-editor";
import { TIPTAP_EDITOR_COMPACT_MIN_H } from "./tiptap-editor-styles";
import { createImageUploadHandler } from "./tiptap-image-upload";
import { isNotesEmpty } from "./smart-delete-behavior";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import { upsertNodeNotesAction, updateNodeAction } from "@/app/actions";
import { uploadPinMedia } from "@/lib/pin-media";
import { MediaCarousel } from "./media-carousel";
import { AudioCarousel } from "./audio-carousel";
import { MediaLightbox } from "./media-lightbox";
import {
  ACCEPT_AUDIO,
  PERMISSION_BLOCKED_COPY,
  RECORD_FAILED_COPY,
} from "./audio-attach-modal";
import { startAudioRecording, type AudioRecorderHandle } from "./audio-recorder";
import type { PinLayerAction, ToolbarLoadout, PendingMediaUpload } from "./pin-state";
import type {
  NodeRecord,
  NoteRecord,
  MediaRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
} from "@/lib/walkthroughs";
import { AudioRangeControls } from "./audio-range-controls";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions";
import { uploadPinAudio } from "@/lib/pin-audio";

const NOTES_DEBOUNCE_MS = 750;
const MAX_MEDIA_FILES = 10; // UI-SPEC default: max-files-at-once 10

// Phase 03.5-06 / 03.5-09g: three-stage popup model.
//   "compact-pill" — title input + lone "+" button. Stage 1, 200px wide,
//                    rounded-full. Used when title is empty AND no content.
//   "compact-mid"  — PopupHeader (title + ⤢ + ✕) + 4-icon row. Stage 2,
//                    280px wide. The new D-01 default for fresh pins.
//   "full"         — PopupHeader + tab strip (Notes / Audio / Media) + tab
//                    body. Stage 3, 280px. Replaces the old stacked layout
//                    so each medium gets full real estate without growing
//                    the popup vertically.
// Pure function — no React, no DOM, no globals. Asserted by pin-layer.test.ts.
export type PopupStage = "compact-pill" | "compact-mid" | "full";
export type PopupTab = "notes" | "audio" | "media";

export function computeStage({
  titleEmpty,
  hasMedia,
  hasAudio,
  hasNotes,
  activeTab,
}: {
  titleEmpty: boolean;
  hasMedia: boolean;
  hasAudio: boolean;
  hasNotes: boolean;
  activeTab: PopupTab | null;
}): PopupStage {
  // A tab open OR any persisted content → full tabbed popup.
  const hasAnyContent = hasMedia || hasAudio || hasNotes || activeTab !== null;
  if (hasAnyContent) return "full";
  if (titleEmpty) return "compact-pill";
  return "compact-mid";
}

/**
 * 03.5-09g: pick the default active tab when stage-3 is entered without an
 * explicit tab choice (e.g. reopening a popup that already has content). Per
 * product decision: always default to Notes on reopen — that's where the
 * highest-density information lives. If notes are empty, fall back through
 * media → audio so the tab body has something to show.
 */
export function pickDefaultTab({
  hasMedia,
  hasAudio,
  hasNotes,
}: {
  hasMedia: boolean;
  hasAudio: boolean;
  hasNotes: boolean;
}): PopupTab {
  if (hasNotes) return "notes";
  if (hasMedia) return "media";
  if (hasAudio) return "audio";
  return "notes";
}

// Phase 03.5-06 (PLAN-CHECK note 5): inline minimal header for stage 1
// (compact-pill). Bypasses <PopupHeader> so the rounded-full pill silhouette
// stays tight (no ⤢/✕ buttons). The "+" button sets local notesEditing=true
// in the parent — NOT a reducer action — which forces stage → "full" on the
// next render. Title input mirrors PopupHeader's draft-persistence + blur-
// save semantics (D-02: empty title reverts to initialTitle / auto-name).
type PopupPillHeadProps = {
  walkthroughId: string;
  nodeId: string;
  initialTitle: string;
  freshFocus: boolean;
  onPlusClick: () => void;
  dispatch: Dispatch<PinLayerAction>;
};

function PopupPillHead({
  walkthroughId,
  nodeId,
  initialTitle,
  freshFocus,
  onPlusClick,
  dispatch,
}: PopupPillHeadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const focusedPreviousTitleRef = useRef<string | null>(null);
  const titleKey = draftKey.node(walkthroughId, nodeId, "title");
  const [lastSeenInitial, setLastSeenInitial] = useState(initialTitle);
  const [name, setName] = useState(() => readDraft(titleKey) ?? initialTitle);
  const [pending, startTransition] = useTransition();

  if (initialTitle !== lastSeenInitial) {
    const previousInitial = lastSeenInitial;
    const inputIsFocused =
      typeof document !== "undefined" && inputRef.current === document.activeElement;
    setLastSeenInitial(initialTitle);
    if (inputIsFocused) {
      focusedPreviousTitleRef.current = previousInitial;
    } else {
      focusedPreviousTitleRef.current = null;
      setName(readDraft(titleKey) ?? initialTitle);
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value;
    focusedPreviousTitleRef.current = null;
    setName(v);
    writeDraft(titleKey, v);
    dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: v });
  }

  // D-02: empty title falls back to initialTitle (the auto-name from
  // create_node_with_auto_name). Same shape as PopupHeader.handleBlur.
  function handleBlur() {
    const trimmed = name.trim();
    const focusedPreviousTitle = focusedPreviousTitleRef.current;
    focusedPreviousTitleRef.current = null;
    if (focusedPreviousTitle !== null && trimmed === focusedPreviousTitle.trim()) {
      setName(initialTitle);
      clearDraft(titleKey);
      return;
    }
    if (trimmed === initialTitle.trim()) {
      clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      setName(initialTitle);
      clearDraft(titleKey);
      dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: initialTitle });
      return;
    }
    startTransition(async () => {
      const result = await updateNodeAction({ nodeId, title: trimmed });
      if (result.ok) {
        clearDraft(titleKey);
        window.dispatchEvent(
          new CustomEvent("walkthrough.node.updated", {
            detail: { walkthroughId, nodeId, fields: { title: trimmed } },
          }),
        );
      } else {
        setName(initialTitle);
      }
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      (e.currentTarget as HTMLInputElement).blur();
    } else if (e.key === "Escape") {
      setName(initialTitle);
      clearDraft(titleKey);
      (e.currentTarget as HTMLInputElement).blur();
    }
  }

  return (
    <div className={POPUP_PILL_HEAD_CLASS}>
      <input
        ref={inputRef}
        data-testid="popup-title"
        value={name}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder="Untitled node"
        autoFocus={freshFocus}
        onFocus={(e) => {
          if (freshFocus) e.currentTarget.select();
        }}
        disabled={pending}
        aria-label="Pin title"
        className={POPUP_TITLE_INPUT_CLASS}
      />
      <button
        type="button"
        aria-label="Add notes"
        title="Add notes"
        className={POPUP_PILL_PLUS_BTN_CLASS}
        onClick={onPlusClick}
      >
        {"+"}
      </button>
    </div>
  );
}

export type PopupProps = {
  walkthroughId: string;
  node: NodeRecord;
  pinElement: HTMLElement | null;
  freshFocus: boolean; // D-04: select-all title on freshly-placed pin
  dispatch: Dispatch<PinLayerAction>;
  /** Per-pin notes — used to decide Add notes button vs editor (D-25). */
  notes: NoteRecord | null;
  /**
   * Plan 03-09: in-session cached note text (PinLayer state.recentNoteText).
   * Preferred over `notes.text` so close+reopen retains current-session edits
   * even though Server Actions don't revalidate the route.
   */
  recentNoteText?: string;
  /** Per-pin photo + video assets — renders MEDIA carousel when non-empty (D-29). */
  nodeMedia: MediaRecord[];
  /** Per-pin audio assets — renders AUDIO carousel when non-empty (D-29). */
  nodeAudio: MediaRecord[];
  /**
   * Per-pin in-flight upload entries (03.5-09c). Drives the popup status line:
   *   "Uploading photo.jpg…" / "Upload failed — too large [Dismiss]".
   * Server-confirmed records flow through state.confirmedMedia → nodeMedia
   * (merged in pin-layer.tsx), so the carousel updates instantly on success
   * without revalidatePath.
   */
  pendingMediaUploads?: ReadonlyArray<PendingMediaUpload>;
  /**
   * Canvas zoom (matches the value used by Pin). Popup scales itself with the
   * same sub-linear formula as the pin — proportional on zoom-out, sqrt on
   * zoom-in — so it stays visually balanced relative to the pin (user
   * feedback: at high zoom popup covered the pin; at low zoom popup looked
   * huge and far away).
   */
  zoom?: number;
  // Phase 03.5-03 (D-11): toolbar loadout state from pinReducer; passed through
  // to TipTapEditor → TipTapToolbar so the auto-swap effect can dispatch.
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  // Phase 5 Plan 02 — playback / range state for the Audio tab affordances.
  activeRecording?: AudioRecordingRecord | null;
  latestCompletedRecording?: AudioRecordingRecord | null;
  audioRanges?: ReadonlyArray<AudioRangeRecord>;
  playbackSeekRef?: React.MutableRefObject<((nodeId: string) => void) | null>;
};

export function Popup({
  walkthroughId,
  node,
  pinElement,
  freshFocus,
  dispatch,
  notes,
  recentNoteText,
  nodeMedia,
  nodeAudio,
  pendingMediaUploads = [],
  zoom = 1,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  activeRecording = null,
  latestCompletedRecording = null,
  audioRanges = [],
  playbackSeekRef,
}: PopupProps) {
  const arrowRef = useRef<SVGSVGElement>(null);

  // Two related scale factors:
  //   pinVisualScale — what the pin actually looks like on screen (matches
  //     pin.tsx's composedScale: identity on zoom-out, sqrt on zoom-in). The
  //     virtual reference uses this so Floating UI's offset is computed
  //     against the pin's real extents (popup never covers the pin).
  //   popupScale — the popup's own visual scale. Caps at 1 on zoom-in so
  //     the popup doesn't grow huge at high zoom (user feedback: zoom-out
  //     looked right, zoom-in was way too big). Also keeps Floating UI's
  //     boundary clamping accurate — Floating UI doesn't know about CSS
  //     transforms applied post-positioning, so a CSS-scaled popup would
  //     overflow the boundary on zoom-in. Capping at 1 sidesteps that.
  const safeZoom = Math.max(zoom, 0.01);
  const pinVisualScale = safeZoom > 1 ? Math.sqrt(safeZoom) : safeZoom;
  const popupScale = Math.min(safeZoom, 1);
  const STABLE_PIN_BASE = 22;

  // Virtual reference for Floating UI. Returns a square at the pin's visual
  // center sized to match the pin's actual on-screen size (22 * popupScale)
  // — NOT including hover scale, which would otherwise wobble the popup as
  // the user mouses on/off the pin. Floating UI sees a stable rect that
  // grows/shrinks with zoom, so the offset distance is computed against the
  // real pin extents (popup never covers the pin on zoom-in, never floats
  // far on zoom-out).
  const stableReference = useMemo(() => {
    if (!pinElement) return null;
    const size = STABLE_PIN_BASE * pinVisualScale;
    const half = size / 2;
    return {
      contextElement: pinElement,
      getBoundingClientRect: () => {
        const r = pinElement.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        return {
          x: cx - half,
          y: cy - half,
          left: cx - half,
          top: cy - half,
          right: cx + half,
          bottom: cy + half,
          width: size,
          height: size,
          toJSON() {
            return this;
          },
        } as DOMRect;
      },
    };
  }, [pinElement, pinVisualScale]);

  // The walkthrough's outer flex container is marked with [data-popup-portal].
  // It contains the FloorRail, the canvas wrapper (which has the toolbar /
  // zoom controls / notes drawer as children), and the viewport itself, but
  // it does NOT contain the TabStrip (above it) or the AppHeader (above
  // that). The container has overflow-hidden, so the popup is clipped at
  // its edges — popup can never extend up over the TabStrip / share bar or
  // out the screen edges. Inside the container the popup is free to extend
  // anywhere; the FloorRail / NotesDrawer / ViewerToolbar / ZoomControls
  // each carry a higher z-index than the popup (10) so they paint over it
  // — the popup visually "passes under" them instead of being shifted away.
  const portalRoot = useMemo<HTMLElement | undefined>(() => {
    if (typeof document === "undefined") return undefined;
    const el = document.querySelector<HTMLElement>("[data-popup-portal]") ?? undefined;
    return el;
  }, [node.id]);

  // Gap from pin scales with pin's visual size, but tighter than before so
  // the popup feels close to the pin even on zoom-out. Pin at 22px → 8px
  // gap; pin at 11px (zoom-out 0.5) → 4px gap; pin at 38px (zoom 3) → 14px
  // gap. (User feedback: previous 12-multiplier looked too far on zoom-out.)
  const pinGapPx = 8 * pinVisualScale;

  // Memoized so useFloating doesn't re-initialize on every render (which,
  // combined with animationFrame:true autoUpdate, was creating a re-render
  // feedback loop and tripping React's "Maximum update depth exceeded" guard).
  const whileElementsMounted = useCallback(
    (
      reference: Parameters<typeof autoUpdate>[0],
      floating: HTMLElement,
      updateFn: () => void,
    ) => autoUpdate(reference, floating, updateFn, { animationFrame: true }),
    [],
  );
  const middleware = useMemo(
    () => [
      offset(pinGapPx),
      // 03.5-09f: flip to placement="bottom" when the tall full-stage popup
      // (media + audio + notes) would overflow the portal-root's top edge
      // and disappear behind the TabStrip / AppHeader. `padding: 8` keeps a
      // little breathing room between the popup head and the portal-root
      // top so the flip triggers a few pixels before strict clipping. We
      // still don't add shift() — horizontal chrome (FloorRail, ZoomControls)
      // is allowed to paint over the popup edge per the prior design.
      flip({ padding: 8 }),
      arrow({ element: arrowRef }),
    ],
    [pinGapPx],
  );

  const { refs, floatingStyles, context, placement } = useFloating({
    open: true,
    // animationFrame:true recomputes per frame so the popup tracks the pin
    // through canvas zoom/pan (CSS transform on an ancestor — autoUpdate's
    // default resize+scroll watchers don't see those). RESEARCH.md Pitfall 5.
    whileElementsMounted,
    placement: "top",
    // flip() is enabled (03.5-09f) so the popup snaps below the pin when
    // the tall stage-3 layout would clip behind chrome at the top. shift()
    // is still intentionally NOT used — horizontal chrome paints over the
    // popup via z-index instead of pushing it.
    middleware,
  });

  // Floating UI requires virtual references to be set via setPositionReference,
  // not the elements.reference option (which only accepts real DOM nodes).
  // Without this, the popup silently fell back to using pinElement.getBoundingClientRect,
  // which includes the hover scale and the zoom layer's transform — so the
  // popup followed the pin's wobble during zoom and lost its stable offset.
  useEffect(() => {
    refs.setPositionReference(stableReference);
  }, [refs, stableReference]);

  // Anchor side of the popup (the side closest to the pin). When we scale
  // the popup card with CSS transform, set transform-origin to that side so
  // the popup grows/shrinks AWAY from the pin — the pin-side edge stays put
  // and the offset distance is preserved at any scale.
  const transformOrigin = placement.startsWith("top")
    ? "50% 100%"
    : placement.startsWith("bottom")
      ? "50% 0%"
      : placement.startsWith("left")
        ? "100% 50%"
        : "0% 50%";

  // D-25: notes section state.
  // initialNotes: prefer localStorage draft (POP-08 / D-36), then in-session cache
  // (Plan 03-09 — see PopupProps.recentNoteText), then notes.text from DB.
  const notesKey = draftKey.node(walkthroughId, node.id, "notes");
  const initialNotes = readDraft(notesKey) ?? recentNoteText ?? notes?.text ?? null;
  const hasExistingNotes = !isNotesEmpty(initialNotes);
  const noteCountedRef = useRef(hasExistingNotes);

  // 03.5-09g: replaces the old `notesEditing` boolean. activeTab=null means
  // stage-2 (compact-mid icon row); any non-null value forces stage-3 with
  // that tab open. Default tab on reopen with content is always "notes" per
  // product decision (pickDefaultTab).
  const hasAnyExistingContent =
    hasExistingNotes || nodeMedia.length > 0 || nodeAudio.length > 0;
  const [activeTab, setActiveTab] = useState<PopupTab | null>(
    hasAnyExistingContent
      ? pickDefaultTab({
          hasMedia: nodeMedia.length > 0,
          hasAudio: nodeAudio.length > 0,
          hasNotes: hasExistingNotes,
        })
      : null,
  );
  const [notesFocusRequestId, setNotesFocusRequestId] = useState(0);
  const [notesContent, setNotesContent] = useState<string | null>(initialNotes);
  // 03.5-09g: lightbox state — single instance shared by the popup's media
  // carousel; sidebar has its own.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const [, startNotesSave] = useTransition();
  const notesDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hidden file input ref for Add media (D-26).
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  const audioRecorderRef = useRef<AudioRecorderHandle | null>(null);
  const audioWaveBufferRef = useRef<Uint8Array<ArrayBuffer>>(new Uint8Array(new ArrayBuffer(512)));
  const [audioRecording, setAudioRecording] = useState(false);
  const [audioPaused, setAudioPaused] = useState(false);
  const [audioElapsedMs, setAudioElapsedMs] = useState(0);
  const [audioMicLevel, setAudioMicLevel] = useState(0);
  const [audioWaveTick, setAudioWaveTick] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [pendingAudioPreview, setPendingAudioPreview] = useState<{
    id: string;
    fileName: string;
    url: string;
    status: "uploading" | "uploaded" | "error";
    mediaId?: string;
  } | null>(null);
  const pendingAudioUrlRef = useRef<string | null>(null);
  const [audioUploading, startAudioUpload] = useTransition();

  // Phase 03.5-04 (D-14): editor-flavor image upload handler. Built once per
  // mount per nodeId — captures nodeId in the closure for pin-media uploads;
  // the editor instance is provided by TipTapEditor on each invocation
  // (toolbar click or FileHandler paste/drop), avoiding the lifecycle race
  // around useEditor({ immediatelyRender: false }).
  const imageUploadHandler = useMemo(
    () => createImageUploadHandler({ walkthroughId, nodeId: node.id }),
    [node.id, walkthroughId],
  );

  // Cleanup debounce timer on unmount.
  useEffect(() => () => {
    if (notesDebounceTimer.current) clearTimeout(notesDebounceTimer.current);
  }, []);

  useEffect(() => {
    return () => {
      if (audioRecorderRef.current) audioRecorderRef.current.cancel();
      audioRecorderRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pendingAudioUrlRef.current) URL.revokeObjectURL(pendingAudioUrlRef.current);
      pendingAudioUrlRef.current = null;
    };
  }, []);

  function showPendingAudioPreview(blob: Blob, fileName: string) {
    let url: string;
    try {
      url = URL.createObjectURL(blob);
    } catch {
      setPendingAudioPreview(null);
      return;
    }
    if (pendingAudioUrlRef.current) URL.revokeObjectURL(pendingAudioUrlRef.current);
    pendingAudioUrlRef.current = url;
    setPendingAudioPreview((prev) => {
      return {
        id: `local-audio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fileName,
        url,
        status: "uploading",
      };
    });
  }

  function setPendingAudioStatus(status: "uploaded" | "error", mediaId?: string) {
    setPendingAudioPreview((prev) => (prev ? { ...prev, status, mediaId } : prev));
  }

  useEffect(() => {
    if (!audioRecording) return;
    const t = setInterval(() => {
      setAudioElapsedMs(audioRecorderRef.current?.getElapsedMs() ?? 0);
    }, 250);
    return () => clearInterval(t);
  }, [audioRecording]);

  useEffect(() => {
    if (!audioRecording) {
      setAudioMicLevel(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const recorder = audioRecorderRef.current;
      if (recorder) {
        setAudioMicLevel(recorder.getLevel());
        recorder.readWaveform(audioWaveBufferRef.current);
        setAudioWaveTick((v) => (v + 1) % 1_000_000);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioRecording]);

  function handleNotesChange(json: string) {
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
    // Plan 03-09: cache in PinLayer state so close+reopen retains the edit
    // even before the debounced save fires.
    dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: node.id, text: json });
    if (notesDebounceTimer.current) clearTimeout(notesDebounceTimer.current);
    notesDebounceTimer.current = setTimeout(() => {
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

  // Add media file picker handler (D-26).
  // Uploads up to MAX_MEDIA_FILES files via uploadPinMedia (Plan 03 helper).
  // 03.5-09c: dispatch MEDIA_UPLOAD_STARTED before the upload so the popup
  // shows "Uploading…"; on success dispatch MEDIA_UPLOAD_CONFIRMED with the
  // freshly-fetched signed read URL so the MediaCarousel updates instantly
  // without waiting for revalidatePath; on failure dispatch
  // MEDIA_UPLOAD_FAILED so the user sees an inline error with a Dismiss button.
  // 03.5-09l: the in-flight File is retained on the pending entry so the
  // in-carousel Retry button can re-fire uploadPinMedia without a re-pick.
  function startUpload(localId: string, file: File, kind: "photo" | "video") {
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
      const record: MediaRecord = {
        id: result.mediaAssetId,
        kind,
        node_id: node.id,
        captured_at_ms: Date.now(),
        storage_path: "",
        created_during_recording_id: result.createdDuringRecordingId,
        createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
        signedUrl: urlRes.signedReadUrl,
      };
      dispatch({ type: "MEDIA_UPLOAD_CONFIRMED", pinId: node.id, localId, record });
      window.dispatchEvent(
        new CustomEvent("walkthrough.media.confirmed", {
          detail: { walkthroughId, nodeId: node.id, mediaId: record.id, kind: record.kind, counted: true },
        }),
      );
    })();
  }

  function onFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_MEDIA_FILES);
    e.target.value = "";
    for (const file of files) {
      const localId = `optimistic-${node.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isVideo = file.type.startsWith("video/");
      const kind: "photo" | "video" = isVideo ? "video" : "photo";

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

  function openGlobalMediaLinkPanel() {
    window.dispatchEvent(
      new CustomEvent("walkthrough.global-media.open", {
        detail: { walkthroughId, nodeId: node.id },
      }),
    );
  }

  // 03.5-09l: in-carousel Retry — flips the entry back to "uploading" and
  // re-fires uploadPinMedia with the captured File. uploadPinMedia already
  // requests a fresh signed URL each call, so the previously-burned URL is
  // not reused.
  function onRetryMediaUpload(localId: string) {
    const pending = pendingMediaUploads.find((u) => u.localId === localId);
    if (!pending || !pending.file) {
      return;
    }
    window.dispatchEvent(
      new CustomEvent("walkthrough.media.started", {
        detail: { walkthroughId, nodeId: node.id, localId, kind: pending.kind },
      }),
    );
    dispatch({ type: "MEDIA_UPLOAD_RETRY", pinId: node.id, localId });
    startUpload(localId, pending.file, pending.kind);
  }

  function onDismissMediaUpload(localId: string) {
    dispatch({ type: "MEDIA_UPLOAD_DISMISSED", pinId: node.id, localId });
  }

  async function handlePopupStartRecording() {
    setAudioError(null);
    try {
      audioRecorderRef.current = await startAudioRecording();
      setAudioElapsedMs(0);
      setAudioPaused(false);
      setAudioRecording(true);
    } catch (e: unknown) {
      const name = (e as Error)?.name ?? "";
      setAudioError(
        name === "NotAllowedError" || name === "PermissionDeniedError"
          ? PERMISSION_BLOCKED_COPY
          : RECORD_FAILED_COPY,
      );
    }
  }

  function handlePopupTogglePauseRecording() {
    const recorder = audioRecorderRef.current;
    if (!recorder) return;
    if (recorder.isPaused()) {
      recorder.resume();
      setAudioPaused(false);
    } else {
      recorder.pause();
      setAudioPaused(true);
    }
  }

  async function handlePopupStopRecording() {
    const recorder = audioRecorderRef.current;
    if (!recorder) return;
    const { blob, mimeType, fileExtension } = await recorder.stop();
    audioRecorderRef.current = null;
    setAudioRecording(false);
    setAudioPaused(false);
    const ts = Date.now();
    const fileName = `recording-${ts}.${fileExtension}`;
    showPendingAudioPreview(blob, fileName);
    startAudioUpload(async () => {
      const result = await uploadPinAudio({
        nodeId: node.id,
        blob,
        fileName,
        fileType: mimeType,
      });
      if (!result.ok) {
        setPendingAudioStatus("error");
        setAudioError(result.reason);
        return;
      }
      const urlRes = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.audioId,
      });
      if (!urlRes.ok) {
        setPendingAudioStatus("error");
        setAudioError(urlRes.reason);
        return;
      }
      setPendingAudioStatus("uploaded", result.audioId);
      dispatch({
        type: "MEDIA_UPLOAD_CONFIRMED",
        pinId: node.id,
        localId: `audio-${result.audioId}`,
        record: {
          id: result.audioId,
          kind: "audio",
          node_id: node.id,
          captured_at_ms: ts,
          storage_path: "",
          created_during_recording_id: result.createdDuringRecordingId,
          createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
          signedUrl: urlRes.signedReadUrl,
        },
      });
    });
  }

  function handleAudioFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAudioError(null);
    showPendingAudioPreview(file, file.name);
    startAudioUpload(async () => {
      const result = await uploadPinAudio({
        nodeId: node.id,
        blob: file,
        fileName: file.name,
        fileType: file.type,
      });
      if (!result.ok) {
        setPendingAudioStatus("error");
        setAudioError(result.reason);
        return;
      }
      const urlRes = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.audioId,
      });
      if (!urlRes.ok) {
        setPendingAudioStatus("error");
        setAudioError(urlRes.reason);
        return;
      }
      setPendingAudioStatus("uploaded", result.audioId);
      dispatch({
        type: "MEDIA_UPLOAD_CONFIRMED",
        pinId: node.id,
        localId: `audio-${result.audioId}`,
        record: {
          id: result.audioId,
          kind: "audio",
          node_id: node.id,
          captured_at_ms: Date.now(),
          storage_path: "",
          created_during_recording_id: result.createdDuringRecordingId,
          createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
          signedUrl: urlRes.signedReadUrl,
        },
      });
    });
  }

  // ── Phase 03.5-06 (D-01, D-03): three-stage rendering ────────────────────
  // Computed every render — stage transitions are pure derivations of node
  // content + notesEditing local state. recentNoteText is the in-session
  // cached notes text (pinReducer.recentNoteText.get(node.id)) — see
  // PopupProps doc above. notesEditing flips true the moment the user clicks
  // the Notes icon on the stage-2 row, which alone forces stage = "full".
  const titleEmpty = node.title.trim().length === 0;
  const hasMedia = nodeMedia.length > 0;
  const hasAudio = nodeAudio.length > 0;
  const hasNotes = !isNotesEmpty(recentNoteText ?? notes?.text ?? null);
  const stage = computeStage({ titleEmpty, hasMedia, hasAudio, hasNotes, activeTab });
  // 03.5-09g: in stage-3, derive an `effectiveTab` so the body always knows
  // which surface to render — defaults to "notes" if no explicit tab was
  // chosen yet (e.g. content reopen).
  const effectiveTab: PopupTab =
    activeTab ?? pickDefaultTab({ hasMedia, hasAudio, hasNotes });
  const tabBodyClass = "h-[168px] overflow-hidden flex flex-col";

  function selectPopupTab(next: PopupTab) {
    dispatch({ type: "FRESH_NODE_CONSUMED" });
    if (effectiveTab === "audio" && next !== "audio" && pendingAudioPreview?.status === "uploaded") {
      setPendingAudioPreview(null);
    }
    if (effectiveTab === "media" && next !== "media") {
      dispatch({ type: "MEDIA_UPLOADED_PENDING_CLEARED", pinId: node.id });
    }
    if (next === "notes") setNotesFocusRequestId((v) => v + 1);
    setActiveTab(next);
  }

  return (
    <FloatingPortal root={portalRoot}>
      <div
        ref={refs.setFloating}
        style={{
          ...floatingStyles,
          transform: `${floatingStyles.transform ?? ""} scale(${popupScale})`.trim(),
          transformOrigin,
        }}
        data-testid="pin-popup"
        data-pin-id={node.id}
        data-popup-stage={stage}
        className={`${POPUP_CARD_CLASS} ${POPUP_CARD_STAGE_CLASS[stage]}`}
      >
        {/* ── Stage 1 (compact-pill) — D-01: empty title + no content ──
            Inline minimal header per PLAN-CHECK note 5: bypasses <PopupHeader>
            so the rounded-full pill stays visually tight (no ⤢/✕ buttons).
            The "+" button sets local notesEditing=true (NOT a reducer action),
            which forces computeStage → "full" on the next render.
        */}
        {stage === "compact-pill" && (
          <PopupPillHead
            walkthroughId={walkthroughId}
            nodeId={node.id}
            initialTitle={node.title}
            freshFocus={freshFocus}
            onPlusClick={() => {
              dispatch({ type: "FRESH_NODE_CONSUMED" });
              setNotesFocusRequestId((v) => v + 1);
              setActiveTab("notes");
            }}
            dispatch={dispatch}
          />
        )}

        {/* ── Stage 2 (compact-mid) — D-01 default ── */}
        {stage === "compact-mid" && (
          <>
            <PopupHeader
              walkthroughId={walkthroughId}
              nodeId={node.id}
              initialTitle={node.title}
              freshFocus={freshFocus}
              dispatch={dispatch}
            />
            <PopupIconRow
              onNotes={() => selectPopupTab("notes")}
              onAudio={() => selectPopupTab("audio")}
              onMedia={() => selectPopupTab("media")}
            />
          </>
        )}

        {/* ── Stage 3 (full) — D-03: structured body with conditional sections ── */}
        {stage === "full" && (
          <>
            <PopupHeader
              walkthroughId={walkthroughId}
              nodeId={node.id}
              initialTitle={node.title}
              freshFocus={freshFocus}
              dispatch={dispatch}
            />

            {/* 03.5-09g: tabbed body. Tab strip swaps the body between the
                Notes editor, the Audio scrubber/uploader, and the Media
                gallery. The popup width stays fixed; only the active tab's
                surface gets vertical room (no more stacked scroll). */}
            <div className={POPUP_BODY_CLASS}>
              {/* 03.5-09h: icon-only tab strip. Hover tooltip (title attr)
                  surfaces the label. Selected tab is marked by an underline
                  bar so the row stays compact even with three icons. */}
              <div
                role="tablist"
                aria-label="Pin content"
                className="flex items-stretch gap-0 border-b border-[var(--divider-on-surface)]"
              >
                {(
                  [
                    { tab: "notes", label: "Notes", Icon: NotesIcon },
                    { tab: "audio", label: "Audio", Icon: AudioIcon },
                    { tab: "media", label: "Media", Icon: MediaIcon },
                  ] as const
                ).map(({ tab, label, Icon }) => {
                  const selected = effectiveTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-label={label}
                      title={label}
                      onClick={() => selectPopupTab(tab)}
                      data-testid={`popup-tab-${tab}`}
                      className={`flex flex-1 items-center justify-center px-2 py-1.5 transition-colors ${
                        selected
                          ? "text-[var(--text-primary)] border-b-2 border-[var(--accent)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Icon />
                    </button>
                  );
                })}
              </div>

              {/* Fixed shared tab body. Notes may scroll inside its editor;
                  Audio and Media stay fixed because their carousels page items. */}
              <div className={tabBodyClass}>
                {/* ── NOTES tab ── */}
                {effectiveTab === "notes" && (
                  <section
                    role="tabpanel"
                    aria-labelledby="popup-tab-notes"
                    className={`${POPUP_SECTION_CLASS} flex-1 min-h-0`}
                  >
                    <div
                      className={`${TIPTAP_EDITOR_COMPACT_MIN_H} h-full w-[215px] px-0 -mx-[10px]`}
                    >
                      <TipTapEditor
                        content={notesContent}
                        placeholder="Type notes for this pin…"
                        density="compact"
                        onChange={handleNotesChange}
                        focusRequestId={notesFocusRequestId}
                        toolbarLoadout={toolbarLoadout}
                        toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                        dispatch={dispatch}
                      />
                    </div>
                  </section>
                )}

                {/* ── AUDIO tab — single-row header with three actions
                    (Record / Upload / Timestamp). Mirrors the Notes tab's
                    rich-text toolbar shape: one line of controls at the
                    top, content below. Timestamp stays disabled until
                    Phase 5 ships walkthrough-master audio sync. */}
                {effectiveTab === "audio" && (
                  <section
                    role="tabpanel"
                    aria-labelledby="popup-tab-audio"
                    className={`${POPUP_SECTION_CLASS} flex-1 min-h-0 overflow-hidden`}
                  >
                    <div className="flex items-stretch gap-1 border-b border-[var(--divider-on-surface)] pb-1">
                      <button
                        type="button"
                        className={`flex-1 rounded px-2 py-1 text-[11px] hover:bg-[var(--bg-elev-2)] ${
                          audioRecording
                            ? "text-[var(--accent-danger,#ef4444)]"
                            : "text-[var(--text-primary)]"
                        }`}
                        onClick={audioRecording ? handlePopupStopRecording : handlePopupStartRecording}
                        disabled={audioUploading}
                        data-testid="popup-audio-record"
                      >
                        {audioRecording ? "Stop" : "Record"}
                      </button>
                      <button
                        type="button"
                        className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
                        onClick={() => audioFileInputRef.current?.click()}
                        disabled={audioRecording || audioUploading}
                        data-testid="popup-audio-upload"
                      >
                        Upload
                      </button>
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        title="Available after Phase 5 — link to walkthrough audio timestamps"
                        className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] opacity-40 cursor-not-allowed"
                        data-testid="popup-audio-timestamp"
                      >
                        Timestamp
                      </button>
                    </div>
                    {audioError && !audioRecording && (
                      <div className="flex min-h-[24px] items-center justify-center px-1 text-[11px] text-[var(--accent-danger,#f87171)]" role="alert">
                        {audioError}
                      </div>
                    )}
                    {(hasAudio || audioRecording || audioUploading || pendingAudioPreview) && (
                      <AudioCarousel
                        items={nodeAudio}
                        thumbSize="compact"
                        uploading={audioUploading && !audioRecording}
                        pendingAudio={pendingAudioPreview}
                        onPendingAudioUnavailable={() => setPendingAudioPreview(null)}
                        recording={
                          audioRecording
                            ? {
                                elapsedMs: audioElapsedMs,
                                level: audioMicLevel,
                                samples: audioWaveBufferRef.current,
                                paused: audioPaused,
                                onPauseToggle: handlePopupTogglePauseRecording,
                              }
                            : undefined
                        }
                        onDeleted={(audioId) =>
                          dispatch({
                            type: "MEDIA_DELETED",
                            pinId: node.id,
                            mediaId: audioId,
                          })
                        }
                      />
                    )}
                    {/* Phase 5 Plan 02 — per-node range marking + chips. Renders
                        regardless of whether the per-pin AudioCarousel has
                        items because ranges live in audio_ranges (master
                        recording timestamps), not in media_assets. */}
                    <AudioRangeControls
                      nodeId={node.id}
                      activeRecording={activeRecording}
                      latestCompletedRecording={latestCompletedRecording}
                      audioRanges={audioRanges}
                      onSeekToMs={() => {
                        // Chip click on the popup's range list seeks the
                        // master playback timeline by the node id (the timeline
                        // resolves the pin's own range start_ms internally).
                        playbackSeekRef?.current?.(node.id);
                      }}
                    />
                  </section>
                )}

                {/* ── MEDIA tab — order top-to-bottom (per 03.5-09j user
                    feedback): "Add" affordance, in-flight upload list,
                    then the carousel. */}
                {effectiveTab === "media" && (
                  <section
                    role="tabpanel"
                    aria-labelledby="popup-tab-media"
                    className={`${POPUP_SECTION_CLASS} flex-1 min-h-0 overflow-hidden`}
                  >
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Upload
                      </button>
                      <button
                        type="button"
                        className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
                        onClick={openGlobalMediaLinkPanel}
                      >
                        Link
                      </button>
                    </div>
                    {/* 03.5-09l: in-flight uploads now ride INSIDE the carousel
                        as synthetic slides at the end of the deck. The earlier
                        <ul> approach pushed the carousel down with a stacked
                        status row per concurrent upload. */}
                    <div className="flex min-h-0 flex-1 items-center justify-center">
                      <MediaCarousel
                        items={nodeMedia}
                        thumbSize="compact"
                        pendingUploads={pendingMediaUploads}
                        onItemClick={(idx) => setLightboxIndex(idx)}
                        onDeleted={(mediaId) =>
                          dispatch({
                            type: "MEDIA_DELETED",
                            pinId: node.id,
                            mediaId,
                          })
                        }
                        onRetryUpload={onRetryMediaUpload}
                        onDismissUpload={onDismissMediaUpload}
                      />
                    </div>
                  </section>
                )}
              </div>
            </div>
          </>
        )}

        {/* Hidden file input — must remain mounted regardless of stage so the
            stage-2 Media icon click-through works without re-mounting the
            input element (which would lose the user's just-clicked event).
            Accepts image/* + video/*, multi-select up to MAX_MEDIA_FILES.
        */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={onFilesSelected}
          className="hidden"
          aria-hidden
        />
        <input
          ref={audioFileInputRef}
          type="file"
          accept={ACCEPT_AUDIO}
          onChange={handleAudioFilePicked}
          className="hidden"
          aria-hidden
        />

        <FloatingArrow
          ref={arrowRef}
          context={context}
          fill={POPUP_TAIL_FILL}
          stroke={POPUP_TAIL_STROKE}
          strokeWidth={1}
        />
      </div>

      {/* 03.5-09g: lightbox lives outside the popup card so it isn't clipped
          by the popup's overflow + transform; rendered into the same
          FloatingPortal root (which is the [data-popup-portal] container —
          it has overflow-hidden but the lightbox uses fixed inset-0 / 100%
          width to fill the viewport regardless). */}
      <MediaLightbox
        open={lightboxIndex !== null}
        items={nodeMedia}
        initialIndex={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
    </FloatingPortal>
  );
}
