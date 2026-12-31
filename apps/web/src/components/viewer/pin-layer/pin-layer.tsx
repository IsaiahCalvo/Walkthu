"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactElement } from "react";
import { usePublishSearchNodes } from "../floor-rail-node-search";
import { nextDefaultNodeTitle } from "./node-default-title";
import { NotesLoadedContext } from "./notes-loaded-context";
import { NotePhotosContext } from "./note-pictures";
import { PinOverlay } from "./pin-overlay";
import { Popup } from "./popup";
import { PinHoverTooltip } from "./pin-hover-tooltip";
import { SmartDeleteDialog } from "./smart-delete-dialog";
import { PinSidebar } from "./pin-sidebar";
import { SelectedNodeToolbar } from "./selected-node-toolbar";
import { NodeTypePicker } from "./node-type-picker";
import { NodeSuiteRow } from "./node-suite-row";
import { dropMomentOf } from "./node-drop-moment";
import { isPanelsOverlay } from "@/lib/phone-layout";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { isWebFeatureOn } from "@/lib/release-channel";
import { GlobalWorkspacePanel } from "./global-workspace-panel";
import { AudioAttachModal } from "./audio-attach-modal";
import { usePinReducer } from "./pin-state";
import { PortalToPageWrapper } from "./page-wrapper-portal";
import { usePageOrderDisplay } from "../page-order-display";
import {
  bucketPinLayerNodesByPage,
  buildPinLayerPages,
  getPinLayerPageNodes,
  mapNodeTypesById,
  mapNodesById,
  mergeEffectiveNodeMedia,
  mergeEffectiveNodes,
} from "./pin-layer-model";
import { usePinElementRegistry } from "./use-pin-element-registry";
import { usePinLayerDispatchRef } from "./use-pin-layer-dispatch-ref";
import { usePinchKeepsPick } from "./use-pinch-keeps-pick";
import {
  useAnnotationSelectionChangedEvent,
  useDirectMarkSelection,
  useAvailableAnnotationIds,
  useEscapeDropsPick,
  useNodesHideWithMarks,
  usePickedNodesPresence,
  useSelectAllHotkey,
} from "./use-pin-layer-selection-events";
import { usePinLayerSmartDelete } from "./use-pin-layer-smart-delete";
import { usePendingNodes } from "./use-pending-nodes";
import { useLiveContent } from "./use-live-content";
import { useLiveNodes } from "./use-live-nodes";
import { withLiveNodes } from "./live-nodes";
import { mapPageLocationFields, pageLocationFieldsFor } from "./page-location-fields";
import { useSelectionMode } from "../selection/selection-mode";
import { useIsReadonly, useViewerMode } from "../viewer-mode";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useNodeHistoryHandler } from "./use-node-history";
import { useMediaHistoryHandler } from "./use-media-history";
import {
  useAudioRangeHistoryHandler,
  useLiveAudioRanges,
} from "./use-audio-range-history";
import type { ToolId } from "../viewer-toolbar";
import type {
  AnnotationRecord,
  NodeRecord,
  FloorRecord,
  MediaRecord,
  NodeContentAudit,
  NoteRecord,
  NodeTypeRecord,
  TemplateRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
  TranscriptRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
  ActionItemRecord,
  PageLocationRecord,
} from "@/lib/walkthroughs";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { PinLayerAction } from "./pin-state";
import { NodeChangeNotice } from "./node-change-notice";

export type PinLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  nodeTypes?: NodeTypeRecord[];
  templates?: TemplateRecord[];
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
  /** Server-only content audit used until full media/notes hydrate. */
  nodeContentAudit?: Record<string, NodeContentAudit>;
  nodeContentAuditComplete?: boolean;
  /** False until the full load brings notes; note editors wait for it. */
  notesLoaded?: boolean;
  /** Walkthrough-wide notes row — walkthroughId set, nodeId/floorId null (D-33). */
  walkthroughNotes?: NoteRecord | null;
  /** Each page's Building, Wing and Floor; present when `suite` is on (KAL-587). */
  pageLocations?: PageLocationRecord[];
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
  onRestoreRecording?: (recordingId: string, recording?: AudioRecordingRecord | null) => void;
};

const EMPTY_AUDIO_RANGES: ReadonlyArray<AudioRangeRecord> = [];

export function PinLayer({
  walkthroughId,
  floors,
  nodes,
  nodeTypes = [],
  templates = [],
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
  nodeContentAudit,
  nodeContentAuditComplete,
  notesLoaded = true,
  walkthroughNotes = null,
  pageLocations,
  dispatchRef,
  zoom = 1,
  playbackSeekRef,
  activeRecording = null,
  hasActiveRecording = activeRecording !== null,
  audioRecordings = [],
  latestCompletedRecording = null,
  audioRanges: serverAudioRanges = EMPTY_AUDIO_RANGES,
  transcripts = [],
  transcriptCues = [],
  transcriptInsights = [],
  actionItems = [],
  annotationsByPage = {},
  railControls = null,
  notesRailRootId,
  pinSidebarRootId,
  onDeleteRecording,
  onRestoreRecording,
}: PinLayerProps) {
  const [state, dispatch] = usePinReducer();
  const availableAnnotationIdsRef = useAvailableAnnotationIds(annotationsByPage);
  const { pinElements, onPinMount } = usePinElementRegistry();
  usePinLayerDispatchRef(dispatchRef, dispatch);
  useNodeHistoryHandler({ walkthroughId, dispatch });
  useMediaHistoryHandler({ walkthroughId, dispatch });
  useAudioRangeHistoryHandler(walkthroughId);
  const readonly = useIsReadonly();
  // Signed-in people only: a public link has no account to ask as.
  const { invite } = useViewerMode();
  const live = (!readonly || invite === true) && !isDeviceWalkthrough(walkthroughId);
  useLiveNodes({ walkthroughId, nodes, dispatch, enabled: live });
  useLiveContent({
    walkthroughId,
    nodeNotes,
    walkthroughNotes,
    nodeMedia,
    nodeAudio,
    globalMedia,
    pendingMediaUploads: state.pendingMediaUploads,
    dispatch,
    enabled: live && notesLoaded,
  });
  const currentNodes = useMemo(() => withLiveNodes(nodes, state.liveNodes), [nodes, state.liveNodes]);
  usePendingNodes({ walkthroughId, dispatch, enabled: !readonly && !isDeviceWalkthrough(walkthroughId) });
  const audioRanges = useLiveAudioRanges(walkthroughId, serverAudioRanges);

  // Sync activeTool prop into reducer state (single source of truth: parent's
  // tool state), in the same turn: a press right behind the key takes the new tool.
  useLayoutEffect(() => {
    dispatch({ type: "TOOL_CHANGED", tool: activeTool });
  }, [activeTool, dispatch]);

  // Enumerate all (floorId, pageIndex) pairs we need an overlay for.
  const { addedPages } = usePageOrderDisplay();
  const pages = useMemo(
    () => buildPinLayerPages(floors, pageCount, addedPages),
    [addedPages, floors, pageCount],
  );

  // Merge server-fetched nodes with client-side optimistic adds (newly-placed
  // pins). Server wins on duplicate id — when revalidatePath does eventually
  // fire (or the user reloads), the server node replaces the optimistic entry.
  // 03.5-09 polish: also overlay state.optimisticTitles so popup ↔ sidebar ↔
  // reopen all reflect the latest typed title before the server round-trip.
  const effectiveNodes = useMemo(
    () =>
      mergeEffectiveNodes({
        nodes: currentNodes,
        optimisticNodes: state.optimisticNodes,
        optimisticTitles: state.optimisticTitles,
        optimisticNodeTypeIds: state.optimisticNodeTypeIds,
        deletedNodeIds: state.deletedNodeIds,
      }),
    [
      currentNodes,
      state.optimisticNodes,
      state.optimisticTitles,
      state.optimisticNodeTypeIds,
      state.deletedNodeIds,
    ],
  );
  usePublishSearchNodes(effectiveNodes, state.optimisticPositions);
  const nextNodeTitle = useMemo(() => nextDefaultNodeTitle(effectiveNodes), [effectiveNodes]);
  const pageLocationByPage = useMemo(() => mapPageLocationFields(pageLocations), [pageLocations]);

  // Build a nodeId → NodeRecord lookup for popup rendering.
  const nodeById = useMemo(() => mapNodesById(effectiveNodes), [effectiveNodes]);
  const sidebarNode = state.sidebarPinId ? (nodeById.get(state.sidebarPinId) ?? null) : null;
  const [suiteOn] = useState(() => isWebFeatureOn("suite"));

  useDirectMarkSelection(dispatch);
  useAnnotationSelectionChangedEvent(state.selectedAnnotationIds);
  usePinchKeepsPick(state.selectedPinIds, dispatch);
  usePickedNodesPresence(state.selectedPinIds);
  const pickingWords = useSelectionMode().textSelect;
  useSelectAllHotkey({
    dispatch,
    effectiveNodes,
    availableAnnotationIdsRef,
    canPick: (activeTool === "select" || activeTool === "pan") && !pickingWords,
  });
  useNodesHideWithMarks(dispatch, state.openPopupIds.size > 0);
  useEscapeDropsPick(state.selectedPinIds.size + state.selectedAnnotationIds.size > 0);

  const nodeTypeById = useMemo(() => mapNodeTypesById(nodeTypes), [nodeTypes]);

  // 03.5-09c: merge just-uploaded rows waiting for the next route revalidate.
  // Keep gallery media and audio split so a new recording never appears in the
  // photo/video carousel.
  const effectiveNodeMedia = useMemo(
    () =>
      mergeEffectiveNodeMedia({
        nodeMedia,
        confirmedMedia: state.confirmedMedia,
        deletedMediaIds: state.deletedMediaIds,
        kind: "media",
      }),
    [nodeMedia, state.confirmedMedia, state.deletedMediaIds],
  );

  const optimisticPositions = state.optimisticPositions;
  const onNodes = useMemo(
    () => ({
      nodes: effectiveNodes,
      nodeMedia: effectiveNodeMedia,
      onShowNode: (node: NodeRecord) => {
        // On a phone the panel covers the plan.
        if (isPanelsOverlay()) dispatch({ type: "DRAWER_TOGGLED", force: false });
        dispatchWalkthroughEvent("walkthrough.node.show", {
          walkthroughId,
          node: { ...node, ...optimisticPositions.get(node.id) },
        });
        dispatch({ type: "POPUP_OPENED", pinId: node.id });
      },
    }),
    [dispatch, effectiveNodeMedia, effectiveNodes, optimisticPositions, walkthroughId],
  );

  const effectiveNodeAudio = useMemo(
    () =>
      mergeEffectiveNodeMedia({
        nodeMedia: nodeAudio,
        confirmedMedia: state.confirmedMedia,
        deletedMediaIds: state.deletedMediaIds,
        kind: "audio",
      }),
    [nodeAudio, state.confirmedMedia, state.deletedMediaIds],
  );

  const {
    closeDeleteDialog,
    confirmDeleteDialog,
    deleteDialogContent,
    deleteDialogSet,
    deleteDialogWithContent,
    handleSmartDelete,
  } = usePinLayerSmartDelete({
    walkthroughId,
    // Must include nodes placed this session: they live only in optimistic
    // state until a full reload, and a server-only list made Delete silently
    // skip them.
    nodes: effectiveNodes,
    nodeMedia,
    nodeAudio,
    nodeNotes,
    nodeContentAudit,
    nodeContentAuditComplete,
    state,
    dispatch,
  });

  const handleSmartDeleteRef = useRef(handleSmartDelete);
  useEffect(() => {
    handleSmartDeleteRef.current = handleSmartDelete;
  }, [handleSmartDelete]);

  const handleOverlayEraserClick = useCallback((pinId: string) => {
    handleSmartDeleteRef.current(pinId);
  }, []);

  const handlePlaybackSeek = useCallback(
    (pinId: string) => playbackSeekRef?.current?.(pinId),
    [playbackSeekRef],
  );

  const nodesByPage = useMemo(
    () => bucketPinLayerNodesByPage(effectiveNodes),
    [effectiveNodes],
  );

  const overlayState = useMemo(
    () => ({
      activeTool: state.activeTool,
      dragPinId: state.dragPinId,
      openPopupIds: state.openPopupIds,
      optimisticPositions: state.optimisticPositions,
      playbackHighlightedNodeId: state.playbackHighlightedNodeId,
      selectedPinIds: state.selectedPinIds,
    }),
    [
      state.activeTool,
      state.dragPinId,
      state.openPopupIds,
      state.optimisticPositions,
      state.playbackHighlightedNodeId,
      state.selectedPinIds,
    ],
  );

  const stableAudioRecordings = useMemo(() => [...audioRecordings], [audioRecordings]);
  const stableTranscripts = useMemo(() => [...transcripts], [transcripts]);
  const stableTranscriptCues = useMemo(() => [...transcriptCues], [transcriptCues]);
  const stableTranscriptInsights = useMemo(
    () => [...transcriptInsights],
    [transcriptInsights],
  );
  const stableActionItems = useMemo(() => [...actionItems], [actionItems]);

  const deleteDialogNode = state.deleteDialogPinId
    ? (nodeById.get(state.deleteDialogPinId) ?? null)
    : null;

  // PinLayer renders <PinOverlay> components portalled into each [data-page-key]
  // wrapper found in the DOM.
  return (
    <NotesLoadedContext.Provider value={notesLoaded}>
    <NotePhotosContext.Provider value={effectiveNodeMedia}>
      {!readonly && !isDeviceWalkthrough(walkthroughId) ? (
        <NodeChangeNotice
          walkthroughId={walkthroughId}
          dispatch={dispatch}
          isShown={(nodeId) => nodeById.has(nodeId)}
        />
      ) : null}
      <SelectedNodeToolbar
        walkthroughId={walkthroughId}
        node={!readonly && (activeTool === "select" || activeTool === "pan")
          && state.selectedPinIds.size === 1 && state.selectedAnnotationIds.size === 0
          && state.selectedPinId ? nodeById.get(state.selectedPinId) ?? null : null}
        selectedCount={!readonly && (activeTool === "select" || activeTool === "pan")
          && state.selectedAnnotationIds.size === 0
          ? state.selectedPinIds.size
          : 0}
        dragging={Boolean(state.dragPinId)}
        templates={templates}
        nodeTypes={nodeTypes}
        dispatch={dispatch}
      />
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
            nodes={getPinLayerPageNodes(nodesByPage, { floorId, pageIndex })}
            allNodeCount={effectiveNodes.length}
            nextNodeTitle={nextNodeTitle}
            overlayState={overlayState}
            dispatch={dispatch}
            selectedNodeTypeId={selectedNodeTypeId}
            nodeTypeById={nodeTypeById}
            onPinMount={onPinMount}
            onEraserClick={handleOverlayEraserClick}
            onPlaybackSeek={handlePlaybackSeek}
            zoom={zoom}
            pageLocation={pageLocationFieldsFor(pageLocationByPage, floorId, pageIndex)}
          />
        </PortalToPageWrapper>
      ))}

      {/* Render the active popup. Single-popup invariant — at most one entry. */}
      {Array.from(state.openPopupIds).map((pinId) => {
        const node = nodeById.get(pinId);
        if (!node) return null;
        // A placed Node that was just saved is drawn as a new pin under its
        // saved id, registered one draw later. Its stand-in's pin holds the
        // card for that draw: unmounting it lost the cursor and the letters
        // typed next.
        const popupKey = state.popupKeys?.get(pinId) ?? pinId;
        const pinElement = pinElements.get(pinId) ?? pinElements.get(popupKey) ?? null;
        // Don't mount the popup until the pin's DOM element has been registered.
        // useFloating with a null reference renders the popup at the viewport's
        // top-left for one frame before the pin mounts and re-anchors — visible
        // as a "popup snaps to top-left" flash on first load. Skipping the
        // render until pinElement is non-null avoids that flash; onPinMount
        // updates React state so this render retries with the registered node.
        if (!pinElement) return null;
        // Plan 03-09: prefer the in-session cached note text over the stale
        // initialData snapshot. updateNotesAction does not revalidate, so
        // nodeNotes[pinId] never reflects edits made in the current session
        // until full reload — this cache fixes "type notes → close popup →
        // reopen popup → notes are gone."
        const recentText = state.recentNoteText.get(pinId);
        return (
          <Popup
            key={popupKey}
            walkthroughId={walkthroughId}
            node={node}
            pinElement={pinElement}
            freshFocus={state.freshNodeId === pinId}
            dispatch={dispatch}
            onDelete={readonly ? undefined : () => handleSmartDeleteRef.current(pinId)}
            notes={nodeNotes[pinId] ?? null}
            notesLoaded={notesLoaded}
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
            audioLoaded={notesLoaded}
            dropMoment={dropMomentOf(node, audioRecordings, activeRecording?.id ?? null)}
            nodeTypes={nodeTypes}
            templates={templates}
          />
        );
      })}

      {/* Render a <PinHoverTooltip> for every node (D-39).
          Suppressed when that pin's popup is open OR when the pin is dragging. */}
      {effectiveNodes.map((n) => {
        const pinElement = pinElements.get(n.id) ?? null;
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
        nodeTitle={deleteDialogNode?.title ?? null}
        attachedContent={deleteDialogContent}
        nodeCount={deleteDialogSet.pinIds.length}
        annotationCount={deleteDialogSet.annotationIds.length}
        withContentCount={deleteDialogWithContent}
        onClose={closeDeleteDialog}
        onConfirm={confirmDeleteDialog}
      />

      {/* D-21: per-pin sidebar (380px) — mutex with drawer (D-35); restored 03.5-01. */}
      <PinSidebar
        walkthroughId={walkthroughId}
        open={state.sidebarPinId !== null}
        fields={
          sidebarNode ? (
            // The same Category and Location rows as the pop-up: expanding
            // must never show less than the small pop-up did.
            <>
              <NodeTypePicker
                walkthroughId={walkthroughId}
                nodeId={sidebarNode.id}
                nodeTypeId={sidebarNode.nodeTypeId}
                nodeTypes={nodeTypes}
                templates={templates}
                dispatch={dispatch}
              />
              {suiteOn ? (
                // Keyed so one Node's Location never shows on the next, but
                // stays put when a new Node gets its saved id.
                <NodeSuiteRow
                  key={state.popupKeys?.get(sidebarNode.id) ?? sidebarNode.id}
                  walkthroughId={walkthroughId}
                  node={sidebarNode}
                />
              ) : null}
            </>
          ) : null
        }
        node={sidebarNode}
        notes={state.sidebarPinId ? (nodeNotes[state.sidebarPinId] ?? null) : null}
        recentNoteText={
          state.sidebarPinId ? (state.recentNoteText.get(state.sidebarPinId) ?? null) : null
        }
        notesLoaded={notesLoaded}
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
        audioLoaded={notesLoaded}
        dropMoment={dropMomentOf(sidebarNode, audioRecordings, activeRecording?.id ?? null)}
        portalRootId={pinSidebarRootId}
      />

      {/* Walkthrough-wide right rail: Notes, global Audio, and Action Items. */}
      <GlobalWorkspacePanel
        walkthroughId={walkthroughId}
        open={state.drawerOpen}
        notes={walkthroughNotes}
        notesLoaded={notesLoaded}
        globalMedia={globalMedia}
        onNodes={onNodes}
        recentText={state.recentWalkthroughNoteText}
        dispatch={dispatch}
        toolbarLoadout={state.toolbarLoadout}
        toolbarLoadoutLockedByUser={state.toolbarLoadoutLockedByUser}
        accountPlan={accountPlan}
        transcriptionMode={transcriptionMode}
        audioRecordings={stableAudioRecordings}
        latestCompletedRecording={latestCompletedRecording}
        hasActiveRecording={hasActiveRecording}
        transcripts={stableTranscripts}
        transcriptCues={stableTranscriptCues}
        transcriptInsights={stableTranscriptInsights}
        actionItems={stableActionItems}
        railControls={railControls}
        portalRootId={notesRailRootId}
        onDeleteRecording={onDeleteRecording}
        onRestoreRecording={onRestoreRecording}
      />

      {/* Plan 08: audio attach modal — state-driven open/close via audioModalPinId. */}
      <AudioAttachModal
        walkthroughId={walkthroughId}
        open={state.audioModalPinId !== null}
        nodeId={state.audioModalPinId}
        onClose={() => dispatch({ type: "AUDIO_MODAL_CLOSED" })}
        onAttached={() => dispatch({ type: "AUDIO_MODAL_CLOSED" })}
        dispatch={dispatch}
      />
    </NotePhotosContext.Provider>
    </NotesLoadedContext.Provider>
  );
}
