"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { PinOverlay } from "./pin-overlay";
import { Popup } from "./popup";
import { PinHoverTooltip } from "./pin-hover-tooltip";
import { SmartDeleteDialog } from "./smart-delete-dialog";
import { PinSidebar } from "./pin-sidebar";
import { GlobalWorkspacePanel } from "./global-workspace-panel";
import { AudioAttachModal } from "./audio-attach-modal";
import { advanceDeleteQueue, hasAnyContent, isNotesEmpty } from "./smart-delete-behavior";
import { usePinReducer } from "./pin-state";
import { deleteAnnotationAction, deleteNodeAction } from "@/app/actions";
import type { ToolId } from "../viewer-toolbar";
import {
  isSelectAllHotkey,
  shouldIgnoreViewerHotkeyTarget,
} from "../viewer-hotkeys";
import type {
  AnnotationRecord,
  NodeRecord,
  FloorRecord,
  MediaRecord,
  NoteRecord,
  NodeTypeRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
  TranscriptRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
  ActionItemRecord,
} from "@/lib/walkthroughs";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { PinLayerAction } from "./pin-state";

export type PinLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  nodeTypes?: NodeTypeRecord[];
  selectedNodeTypeId?: string | null;
  pageCount: Record<string, number>;    // floorId → number of pages (PDF) or 1 (image)
  activeTool: ToolId;                    // lifted from WalkthroughViewer
  accountPlan?: AccountPlan;
  transcriptionMode?: UserPreferences["transcriptionMode"];
  /** Per-node media count for hover tooltip (nodeId → count). */
  nodeMediaCount?: Record<string, number>;
  /** Per-node photo+video assets — used by smart-delete to decide silent vs confirm. */
  nodeMedia?: Record<string, MediaRecord[]>;
  /** Per-node audio assets — used by smart-delete to decide silent vs confirm. */
  nodeAudio?: Record<string, MediaRecord[]>;
  /** Walkthrough-wide photo/video assets. */
  globalMedia?: MediaRecord[];
  /** Per-node notes — used by smart-delete to decide silent vs confirm. */
  nodeNotes?: Record<string, NoteRecord>;
  /** Walkthrough-wide notes row — walkthroughId set, nodeId/floorId null (D-33). */
  walkthroughNotes?: NoteRecord | null;
  /**
   * Optional ref callback that receives the PinLayer's dispatch function.
   * Used by walkthrough-viewer.tsx to dispatch DRAWER_TOGGLED when the
   * toolbar notes button is clicked (NOTE-01 / D-35).
   */
  dispatchRef?: React.MutableRefObject<Dispatch<PinLayerAction> | null>;
  /**
   * Current canvas zoom (transform.scale from walkthrough-viewer). Pins
   * counter-scale by 1/zoom so they're always rasterized at native 22px
   * instead of being CSS-upscaled by the zoom layer's transform — fixes the
   * "pins blurry on zoom in" report. Default 1 keeps the no-zoom case sharp.
   */
  zoom?: number;
  /**
   * Phase 5 Plan 02 — ref into the PlaybackTimeline's seek-by-node-id
   * callback. PinLayer wires it onto each Pin so a click during playback
   * jumps the playhead. Null until the timeline is mounted.
   */
  playbackSeekRef?: React.MutableRefObject<((nodeId: string) => void) | null>;
  /** Phase 5 Plan 02 — active recording (if any). Drives "Mark Range" UI. */
  activeRecording?: AudioRecordingRecord | null;
  hasActiveRecording?: boolean;
  audioRecordings?: ReadonlyArray<AudioRecordingRecord>;
  /** Phase 5 Plan 02 — latest completed recording. Drives "show range chips" UI. */
  latestCompletedRecording?: AudioRecordingRecord | null;
  /** Phase 5 Plan 02 — all audio_ranges for the playback target recording. */
  audioRanges?: ReadonlyArray<AudioRangeRecord>;
  transcripts?: ReadonlyArray<TranscriptRecord>;
  transcriptCues?: ReadonlyArray<TranscriptCueRecord>;
  transcriptInsights?: ReadonlyArray<TranscriptInsightRecord>;
  actionItems?: ReadonlyArray<ActionItemRecord>;
  annotationsByPage?: Record<string, AnnotationRecord[]>;
  railControls?: ReactElement<{ railOpen?: boolean }> | null;
  notesRailRootId?: string;
  pinSidebarRootId?: string;
  /** Forwarded to the global Audio panel — fires after a successful soft-delete
   * so the viewer can drop the recording from its merged list. */
  onDeleteRecording?: (recordingId: string) => void;
};

export function PinLayer({
  walkthroughId,
  floors,
  nodes,
  nodeTypes = [],
  selectedNodeTypeId = null,
  pageCount,
  activeTool,
  accountPlan = "free",
  transcriptionMode = "auto",
  nodeMediaCount = {},
  nodeMedia = {},
  nodeAudio = {},
  globalMedia = [],
  nodeNotes = {},
  walkthroughNotes = null,
  dispatchRef,
  zoom = 1,
  playbackSeekRef,
  activeRecording = null,
  hasActiveRecording = activeRecording !== null,
  audioRecordings = [],
  latestCompletedRecording = null,
  audioRanges = [],
  transcripts = [],
  transcriptCues = [],
  transcriptInsights = [],
  actionItems = [],
  annotationsByPage = {},
  railControls = null,
  notesRailRootId,
  pinSidebarRootId,
  onDeleteRecording,
}: PinLayerProps) {
  const [state, dispatch] = usePinReducer();
  const [confirmDeleteQueue, setConfirmDeleteQueue] = useState<string[]>([]);
  const availableAnnotationIdsRef = useRef<string[]>(
    Object.values(annotationsByPage).flatMap((annotations) =>
      annotations.map((annotation) => annotation.id),
    ),
  );

  // Expose dispatch to parent (walkthrough-viewer) via a ref so the notes toolbar
  // button can dispatch DRAWER_TOGGLED without coupling viewer to the reducer (NOTE-01).
  useEffect(() => {
    if (dispatchRef) dispatchRef.current = dispatch;
    return () => { if (dispatchRef) dispatchRef.current = null; };
  }, [dispatch, dispatchRef]);

  // Map from pinId → the pin's DOM element (set by Pin via onPinMount callback).
  useEffect(() => {
    availableAnnotationIdsRef.current = Object.values(annotationsByPage).flatMap(
      (annotations) => annotations.map((annotation) => annotation.id),
    );
  }, [annotationsByPage]);

  useEffect(() => {
    function onAvailableAnnotationsChanged(e: Event) {
      const detail = (e as CustomEvent<{ annotationIds?: string[] }>).detail;
      availableAnnotationIdsRef.current = detail?.annotationIds ?? [];
    }

    window.addEventListener(
      "walkthrough.annotations.available.changed",
      onAvailableAnnotationsChanged,
    );
    return () => {
      window.removeEventListener(
        "walkthrough.annotations.available.changed",
        onAvailableAnnotationsChanged,
      );
    };
  }, []);

  // Used to anchor <Popup> and <PinHoverTooltip> via Floating UI.
  const pinElementRefsMap = useRef<Map<string, HTMLElement>>(new Map());
  // Force a re-render when the map changes so popups pick up new refs.
  const [, setPinRefVersion] = useState(0);

  const onPinMount = useCallback((pinId: string, el: HTMLElement | null) => {
    if (el) {
      pinElementRefsMap.current.set(pinId, el);
    } else {
      pinElementRefsMap.current.delete(pinId);
    }
    // Bump version so any mounted <Popup> / <PinHoverTooltip> re-renders with
    // the correct pinElement reference.
    setPinRefVersion((v) => v + 1);
  }, []);

  // Sync activeTool prop into reducer state (single source of truth: parent's tool state).
  useEffect(() => {
    dispatch({ type: "TOOL_CHANGED", tool: activeTool });
  }, [activeTool, dispatch]);

  const getNodeContentDetails = useCallback(
    (pinId: string) => {
      const confirmed = state.confirmedMedia.get(pinId) ?? [];
      const deleted = state.deletedMediaIds;
      const mediaIds = new Set((nodeMedia[pinId] ?? []).map((m) => m.id));
      const audioIds = new Set((nodeAudio[pinId] ?? []).map((m) => m.id));
      for (const item of confirmed) {
        if (item.kind === "audio") audioIds.add(item.id);
        else mediaIds.add(item.id);
      }

      const mediaCount = Array.from(mediaIds).filter((id) => !deleted.has(id)).length;
      const audioCount = Array.from(audioIds).filter((id) => !deleted.has(id)).length;
      const effectiveNotes = state.recentNoteText.get(pinId) ?? nodeNotes[pinId]?.text;
      const hasNotes = !isNotesEmpty(effectiveNotes);
      const attachedContent = [
        hasNotes ? "notes" : null,
        audioCount > 0 ? `${audioCount} audio ${audioCount === 1 ? "file" : "files"}` : null,
        mediaCount > 0 ? `${mediaCount} media ${mediaCount === 1 ? "item" : "items"}` : null,
      ].filter((item): item is string => item !== null);

      return {
        hasContent: hasAnyContent({ mediaCount, audioCount, hasNotes }),
        attachedContent,
      };
    },
    [
      nodeAudio,
      nodeMedia,
      nodeNotes,
      state.confirmedMedia,
      state.deletedMediaIds,
      state.recentNoteText,
    ],
  );

  // D-13 / D-15: smart-delete handler. Decides silent vs confirm based on pin content.
  const handleSmartDelete = useCallback(
    (pinId: string) => {
      const node = nodes.find((n) => n.id === pinId);
      if (!node) return;
      // Plan 03-09: prefer in-session note text over the stale initialData
      // snapshot — otherwise just-saved notes wouldn't trigger the confirm
      // dialog and the pin would be silent-deleted.
      const contentDetails = getNodeContentDetails(pinId);
      if (contentDetails.hasContent) {
        // With-content path: show confirm dialog (D-15).
        setConfirmDeleteQueue([pinId]);
        dispatch({ type: "DELETE_DIALOG_OPENED", pinId });
      } else {
        // Silent path (D-15): cascade-delete immediately, no dialog. Dispatch
        // NODE_DELETED before the round-trip so the pin disappears instantly;
        // if the server fails we re-add via reload (next session's
        // initialData.nodes is the source of truth).
        dispatch({ type: "NODE_DELETED", nodeId: pinId });
        void deleteNodeAction({ nodeId: pinId }).then((result) => {
          if (result.ok) {
            window.dispatchEvent(
              new CustomEvent("walkthrough.node.deleted", {
                detail: { walkthroughId, nodeId: pinId },
              })
            );
          }
        });
      }
    },
    [nodes, getNodeContentDetails, dispatch, walkthroughId]
  );

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("walkthrough.annotations.selection.changed", {
        detail: { annotationIds: Array.from(state.selectedAnnotationIds) },
      }),
    );
  }, [state.selectedAnnotationIds]);

  const deletePinsNow = useCallback(
    (pinIds: string[]) => {
      for (const pinId of pinIds) {
        dispatch({ type: "NODE_DELETED", nodeId: pinId });
        void deleteNodeAction({ nodeId: pinId }).then((result) => {
          if (result.ok) {
            window.dispatchEvent(
              new CustomEvent("walkthrough.node.deleted", {
                detail: { walkthroughId, nodeId: pinId },
              }),
            );
          }
        });
      }
    },
    [dispatch, walkthroughId],
  );

  const deleteAnnotationsNow = useCallback(
    (annotationIds: string[]) => {
      if (annotationIds.length === 0) return;
      window.dispatchEvent(
        new CustomEvent("walkthrough.annotations.deleted", {
          detail: { annotationIds },
        }),
      );
      for (const annotationId of annotationIds) {
        dispatch({ type: "ANNOTATION_DELETED", annotationId });
        void deleteAnnotationAction({ annotationId });
      }
    },
    [dispatch],
  );

  const advanceContentDeleteDialog = useCallback(
    (nodeId: string | null) => {
      if (!nodeId) {
        setConfirmDeleteQueue([]);
        dispatch({ type: "DELETE_DIALOG_CLOSED" });
        return;
      }
      const next = advanceDeleteQueue(confirmDeleteQueue, nodeId);
      setConfirmDeleteQueue(next.remaining);
      if (next.nextPinId) {
        dispatch({ type: "DELETE_DIALOG_OPENED", pinId: next.nextPinId });
      } else {
        dispatch({ type: "DELETE_DIALOG_CLOSED" });
      }
    },
    [confirmDeleteQueue, dispatch],
  );

  // D-14: keyboard Delete/Backspace on selected pin → smart-delete.
  // Skipped when focus is inside an editable element (avoids intercepting user typing).
  const handleDeleteSelection = useCallback(
    (pinIds: string[], annotationIds: string[]) => {
      const pinsWithContent: string[] = [];
      const pinsWithoutContent: string[] = [];
      for (const pinId of pinIds) {
        if (getNodeContentDetails(pinId).hasContent) pinsWithContent.push(pinId);
        else pinsWithoutContent.push(pinId);
      }

      deletePinsNow(pinsWithoutContent);
      deleteAnnotationsNow(annotationIds);

      if (pinsWithContent.length > 0) {
        setConfirmDeleteQueue(pinsWithContent);
        dispatch({ type: "DELETE_DIALOG_OPENED", pinId: pinsWithContent[0] });
      }
    },
    [deleteAnnotationsNow, deletePinsNow, dispatch, getNodeContentDetails],
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && state.openPopupIds.size > 0) {
        e.preventDefault();
        dispatch({ type: "POPUPS_ALL_CLOSED" });
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const selectedPinIds = Array.from(state.selectedPinIds);
      const selectedAnnotationIds = Array.from(state.selectedAnnotationIds);
      if (selectedPinIds.length === 0 && selectedAnnotationIds.length === 0) return;
      // Skip if focus is inside an editable element — TipTap uses contenteditable (Plan 07).
      const a = document.activeElement;
      if (
        a &&
        (a.tagName === "INPUT" ||
          a.tagName === "TEXTAREA" ||
          (a as HTMLElement).isContentEditable)
      )
        return;
      // D-08 + D-14: restrict to pin-interaction tools only.
      if (!["select", "pan", "place-node", "eraser"].includes(state.activeTool)) return;
      e.preventDefault();
      if (selectedPinIds.length === 1 && selectedAnnotationIds.length === 0) {
        handleSmartDelete(selectedPinIds[0]);
        return;
      }
      handleDeleteSelection(selectedPinIds, selectedAnnotationIds);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    state.selectedPinIds,
    state.selectedAnnotationIds,
    state.openPopupIds,
    state.activeTool,
    handleSmartDelete,
    handleDeleteSelection,
  ]);

  // Enumerate all (floorId, pageIndex) pairs we need an overlay for.
  const pages = useMemo(() => {
    const result: { floorId: string; pageIndex: number }[] = [];
    for (const f of floors) {
      const count = pageCount[f.id] ?? 1;
      for (let i = 0; i < count; i++) {
        result.push({ floorId: f.id, pageIndex: i });
      }
    }
    return result;
  }, [floors, pageCount]);

  // Merge server-fetched nodes with client-side optimistic adds (newly-placed
  // pins). Server wins on duplicate id — when revalidatePath does eventually
  // fire (or the user reloads), the server node replaces the optimistic entry.
  // 03.5-09 polish: also overlay state.optimisticTitles so popup ↔ sidebar ↔
  // reopen all reflect the latest typed title before the server round-trip.
  const effectiveNodes = useMemo(() => {
    const titleOverrides = state.optimisticTitles;
    const hasTitleOverrides = titleOverrides.size > 0;
    const hasOptimisticAdds = state.optimisticNodes.size > 0;
    const hasTombstones = state.deletedNodeIds.size > 0;
    if (!hasTitleOverrides && !hasOptimisticAdds && !hasTombstones) return nodes;

    const apply = (n: NodeRecord): NodeRecord => {
      const t = titleOverrides.get(n.id);
      return t !== undefined && t !== n.title ? { ...n, title: t } : n;
    };

    const serverIds = new Set(nodes.map((n) => n.id));
    const merged = nodes
      .filter((n) => !state.deletedNodeIds.has(n.id))
      .map(apply);
    if (hasOptimisticAdds) {
      for (const [id, n] of state.optimisticNodes) {
        if (!serverIds.has(id) && !state.deletedNodeIds.has(id)) merged.push(apply(n));
      }
    }
    return merged;
  }, [nodes, state.optimisticNodes, state.optimisticTitles, state.deletedNodeIds]);

  // Build a nodeId → NodeRecord lookup for popup rendering.
  const nodeById = useMemo(() => {
    const map = new Map<string, NodeRecord>();
    for (const n of effectiveNodes) map.set(n.id, n);
    return map;
  }, [effectiveNodes]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (shouldIgnoreViewerHotkeyTarget(e.target)) return;
      if (!isSelectAllHotkey(e)) return;
      e.preventDefault();
      dispatch({
        type: "MARQUEE_SELECTION_REPLACED",
        pinIds: effectiveNodes.map((node) => node.id),
        annotationIds: availableAnnotationIdsRef.current,
      });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch, effectiveNodes]);

  const nodeTypeById = useMemo(() => {
    const map = new Map<string, NodeTypeRecord>();
    for (const type of nodeTypes) map.set(type.id, type);
    return map;
  }, [nodeTypes]);

  // 03.5-09c: merge just-uploaded rows waiting for the next route revalidate.
  // Keep gallery media and audio split so a new recording never appears in the
  // photo/video carousel.
  const effectiveNodeMedia = useMemo(() => {
    const tombstones = state.deletedMediaIds;
    const noChanges =
      state.confirmedMedia.size === 0 && tombstones.size === 0;
    if (noChanges) return nodeMedia;
    const merged: Record<string, MediaRecord[]> = {};
    // Filter server-side rows by tombstones first.
    for (const [pinId, list] of Object.entries(nodeMedia)) {
      const filtered =
        tombstones.size > 0 ? list.filter((m) => !tombstones.has(m.id)) : list;
      merged[pinId] = filtered;
    }
    // Then merge in confirmed-but-not-yet-revalidated uploads.
    for (const [pinId, optimistic] of state.confirmedMedia) {
      const existing = merged[pinId] ?? [];
      const existingIds = new Set(existing.map((m) => m.id));
      const additions = optimistic.filter(
        (m) => m.kind !== "audio" && !existingIds.has(m.id) && !tombstones.has(m.id),
      );
      if (additions.length > 0) merged[pinId] = [...existing, ...additions];
    }
    return merged;
  }, [nodeMedia, state.confirmedMedia, state.deletedMediaIds]);

  const effectiveNodeAudio = useMemo(() => {
    const tombstones = state.deletedMediaIds;
    const noChanges =
      state.confirmedMedia.size === 0 && tombstones.size === 0;
    if (noChanges) return nodeAudio;
    const merged: Record<string, MediaRecord[]> = {};
    for (const [pinId, list] of Object.entries(nodeAudio)) {
      const filtered =
        tombstones.size > 0 ? list.filter((m) => !tombstones.has(m.id)) : list;
      merged[pinId] = filtered;
    }
    for (const [pinId, optimistic] of state.confirmedMedia) {
      const existing = merged[pinId] ?? [];
      const existingIds = new Set(existing.map((m) => m.id));
      const additions = optimistic.filter(
        (m) => m.kind === "audio" && !existingIds.has(m.id) && !tombstones.has(m.id),
      );
      if (additions.length > 0) merged[pinId] = [...existing, ...additions];
    }
    return merged;
  }, [nodeAudio, state.confirmedMedia, state.deletedMediaIds]);

  const deleteDialogNode = state.deleteDialogPinId
    ? (nodeById.get(state.deleteDialogPinId) ?? null)
    : null;
  const deleteDialogContent = state.deleteDialogPinId
    ? getNodeContentDetails(state.deleteDialogPinId).attachedContent
    : [];

  // PinLayer renders <PinOverlay> components portalled into each [data-page-key]
  // wrapper found in the DOM.
  return (
    <>
      {pages.map(({ floorId, pageIndex }) => (
        <PortalToPageWrapper
          key={`${floorId}:${pageIndex}`}
          floorId={floorId}
          pageIndex={pageIndex}
        >
          <PinOverlay
            walkthroughId={walkthroughId}
            floorId={floorId}
            pageIndex={pageIndex}
            nodes={effectiveNodes.filter((n) => n.floor_id === floorId && n.pageIndex === pageIndex)}
            allNodes={effectiveNodes}
            state={state}
            dispatch={dispatch}
            selectedNodeTypeId={selectedNodeTypeId}
            nodeTypeById={nodeTypeById}
            onPinMount={onPinMount}
            onEraserClick={handleSmartDelete}
            onPlaybackSeek={(pinId) => playbackSeekRef?.current?.(pinId)}
            zoom={zoom}
          />
        </PortalToPageWrapper>
      ))}

      {/* Render the active popup. Single-popup invariant — at most one entry. */}
      {Array.from(state.openPopupIds).map((pinId) => {
        const node = nodeById.get(pinId);
        if (!node) return null;
        const pinElement = pinElementRefsMap.current.get(pinId) ?? null;
        // Don't mount the popup until the pin's DOM element has been registered.
        // useFloating with a null reference renders the popup at the viewport's
        // top-left for one frame before the pin mounts and re-anchors — visible
        // as a "popup snaps to top-left" flash on first load. Skipping the
        // render until pinElement is non-null avoids that flash; the version
        // bump from onPinMount triggers a re-render that includes the popup.
        if (!pinElement) return null;
        // Plan 03-09: prefer the in-session cached note text over the stale
        // initialData snapshot. updateNotesAction does not revalidate, so
        // nodeNotes[pinId] never reflects edits made in the current session
        // until full reload — this cache fixes "type notes → close popup →
        // reopen popup → notes are gone."
        const recentText = state.recentNoteText.get(pinId);
        return (
          <Popup
            key={pinId}
            walkthroughId={walkthroughId}
            node={node}
            pinElement={pinElement}
            freshFocus={state.freshNodeId === pinId}
            dispatch={dispatch}
            notes={nodeNotes[pinId] ?? null}
            recentNoteText={recentText}
            nodeMedia={effectiveNodeMedia[pinId] ?? []}
            nodeAudio={effectiveNodeAudio[pinId] ?? []}
            pendingMediaUploads={state.pendingMediaUploads.get(pinId) ?? []}
            zoom={zoom}
            toolbarLoadout={state.toolbarLoadout}
            toolbarLoadoutLockedByUser={state.toolbarLoadoutLockedByUser}
            activeRecording={activeRecording}
            latestCompletedRecording={latestCompletedRecording}
            audioRanges={audioRanges}
            playbackSeekRef={playbackSeekRef}
          />
        );
      })}

      {/* Render a <PinHoverTooltip> for every node (D-39).
          Suppressed when that pin's popup is open OR when the pin is dragging. */}
      {effectiveNodes.map((n) => {
        const pinElement = pinElementRefsMap.current.get(n.id) ?? null;
        // visible=false when popup is open or pin is dragging (D-39 suppression)
        const visible =
          !state.openPopupIds.has(n.id) && state.dragPinId !== n.id;
        return (
          <PinHoverTooltip
            key={n.id}
            pinElement={pinElement}
            visible={visible}
            title={n.title}
            mediaCount={nodeMediaCount[n.id] ?? 0}
          />
        );
      })}

      {/* D-15: smart-delete confirm dialog — only shown when pin has content. */}
      <SmartDeleteDialog
        open={state.deleteDialogPinId !== null}
        nodeId={state.deleteDialogPinId}
        nodeTitle={deleteDialogNode?.title ?? null}
        attachedContent={deleteDialogContent}
        onClose={() => {
          advanceContentDeleteDialog(state.deleteDialogPinId);
        }}
        onDeleted={(nodeId) => {
          dispatch({ type: "POPUP_CLOSED", pinId: nodeId });
          // 03.5-09j: tombstone the node client-side so the pin disappears
          // immediately without waiting for a route revalidate.
          dispatch({ type: "NODE_DELETED", nodeId });
          window.dispatchEvent(
            new CustomEvent("walkthrough.node.deleted", {
              detail: { walkthroughId, nodeId },
            }),
          );
          advanceContentDeleteDialog(nodeId);
        }}
      />

      {/* D-21: per-pin sidebar (380px) — mutex with drawer (D-35); restored 03.5-01. */}
      <PinSidebar
        walkthroughId={walkthroughId}
        open={state.sidebarPinId !== null}
        node={state.sidebarPinId ? (nodeById.get(state.sidebarPinId) ?? null) : null}
        notes={state.sidebarPinId ? (nodeNotes[state.sidebarPinId] ?? null) : null}
        nodeMedia={state.sidebarPinId ? (effectiveNodeMedia[state.sidebarPinId] ?? []) : []}
        pendingMediaUploads={
          state.sidebarPinId ? (state.pendingMediaUploads.get(state.sidebarPinId) ?? []) : []
        }
        nodeAudio={state.sidebarPinId ? (effectiveNodeAudio[state.sidebarPinId] ?? []) : []}
        dispatch={dispatch}
        toolbarLoadout={state.toolbarLoadout}
        toolbarLoadoutLockedByUser={state.toolbarLoadoutLockedByUser}
        activeRecording={activeRecording}
        latestCompletedRecording={latestCompletedRecording}
        audioRanges={audioRanges}
        playbackSeekRef={playbackSeekRef}
        portalRootId={pinSidebarRootId}
      />

      {/* Walkthrough-wide right rail: Notes, global Audio, and Action Items. */}
      <GlobalWorkspacePanel
        walkthroughId={walkthroughId}
        open={state.drawerOpen}
        notes={walkthroughNotes}
        globalMedia={globalMedia}
        recentText={state.recentWalkthroughNoteText}
        dispatch={dispatch}
        toolbarLoadout={state.toolbarLoadout}
        toolbarLoadoutLockedByUser={state.toolbarLoadoutLockedByUser}
        accountPlan={accountPlan}
        transcriptionMode={transcriptionMode}
        audioRecordings={[...audioRecordings]}
        latestCompletedRecording={latestCompletedRecording}
        hasActiveRecording={hasActiveRecording}
        transcripts={[...transcripts]}
        transcriptCues={[...transcriptCues]}
        transcriptInsights={[...transcriptInsights]}
        actionItems={[...actionItems]}
        railControls={railControls}
        portalRootId={notesRailRootId}
        onDeleteRecording={onDeleteRecording}
      />

      {/* Plan 08: audio attach modal — state-driven open/close via audioModalPinId. */}
      <AudioAttachModal
        open={state.audioModalPinId !== null}
        nodeId={state.audioModalPinId}
        onClose={() => dispatch({ type: "AUDIO_MODAL_CLOSED" })}
        onAttached={() => dispatch({ type: "AUDIO_MODAL_CLOSED" })}
      />
    </>
  );
}

// Finds the [data-page-key="${floorId}:${pageIndex}"] wrapper and portals children into it.
// Phase 2's PDF settle re-rasterize can replace the wrapper element mid-session
// (new <div data-page-key=...> swapped in by the renderer). The previous version
// of this component called the rAF loop only until the first match, which left
// us holding a detached node after re-rasterize and pin renders silently
// disappeared. Now the rAF check runs continuously: each frame we re-query and
// re-anchor only if document.querySelector returns a DIFFERENT element than the
// one currently held in `target`. Cheap (one querySelector per frame) and
// resilient — also fixes "first load: nodes don't show" intermittents where
// the wrapper exists in DOM but only after several extra frames.
function PortalToPageWrapper({
  floorId,
  pageIndex,
  children,
}: {
  floorId: string;
  pageIndex: number;
  children: React.ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const key = `${floorId}:${pageIndex}`;
    const selector = `[data-page-key="${CSS.escape(key)}"]`;
    let cancelled = false;
    let rafId: number | null = null;
    let current: HTMLElement | null = null;

    function tick() {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(selector);
      if (el !== current) {
        current = el;
        setTarget(el);
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      setTarget(null);
    };
  }, [floorId, pageIndex]);

  if (!target) return null;
  return createPortal(children, target);
}
