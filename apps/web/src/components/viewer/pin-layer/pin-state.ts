"use client";
import {
  applyLiveNodes,
  settleNodeChange,
  unsettleNodeChange,
  type LiveNode,
  type SettledChange,
} from "./live-nodes";
import { useReducer, type Dispatch } from "react";
import { savedMarkId } from "../stroke-layer/stroke-layer-model";
import type { ToolId } from "../viewer-toolbar";
import type { NodeRecord, MediaRecord } from "@/lib/walkthroughs";
import {
  appendPendingMediaUpload,
  confirmPendingMediaUpload,
  deleteConfirmedMedia,
  dismissPendingMediaUpload,
  failPendingMediaUpload,
  pruneUploadedPendingUploads,
  retryPendingMediaUpload,
  waitPendingMediaUpload,
} from "./pin-state-media";
import { carryStandInWork, confirmOptimisticNode, removeOptimisticNode } from "./pin-state-nodes";

// 03.5-09c: per-pin in-flight upload entries surfaced as a status line in the
// popup. Distinct from `confirmedMedia` (which carries already-uploaded
// MediaRecords waiting for a route revalidate).
export type PendingMediaUpload = {
  localId: string;
  fileName: string;
  /** "audio" shows in the Node's audio list, not among its photos. */
  kind: "photo" | "video" | "audio";
  /** "waiting": kept on this device until the connection is back (KAL-688). */
  status: "uploading" | "uploaded" | "error" | "waiting";
  mediaId?: string;
  error?: string;
  // 03.5-09l: retained on the pending entry so the in-carousel Retry button
  // can re-fire uploadPinMedia without the user re-picking the file. Lost on
  // page reload (state is in-memory pinReducer state — fine for transient
  // retry within a session).
  file?: File;
};

export type OptimisticPosition = { xPct: number; yPct: number };

// Phase 03.5-03 D-11: three contextual toolbar loadouts.
// - "default": prose marks + alignment + lists/checklists + table-insert + media slots + Draw entry
// - "table":   table cell ops (insert/delete row/col, toggle header, merge/split, vertical-align) + Done
// - "draw":    custom canvas drawing controls (Plan 07 fills these slots) + Done
// Auto-swap to "table" on cursor entering a tableCell/tableHeader (selectionUpdate).
// Manual swap to "draw" via the Draw toolbar button.
export type ToolbarLoadout = "default" | "table" | "draw";
export type MarqueeSelectionMode = "replace" | "add" | "subtract";

export type PinLayerState = {
  selectedPinId: string | null;
  selectedPinIds: ReadonlySet<string>;
  selectedAnnotationIds: ReadonlySet<string>;
  openPopupIds: ReadonlySet<string>;     // Plan 05 dispatches POPUP_OPENED/CLOSED
  drawerOpen: boolean;                   // Plan 07 dispatches DRAWER_TOGGLED
  sidebarPinId: string | null;           // Plan 07: per-pin expanded sidebar; mutex with drawer (D-35)
  activeTool: ToolId;
  dragPinId: string | null;
  freshNodeId: string | null;            // Plan 05 reads to auto-open popup on D-04
  // A placed Node's pop-up opens under its stand-in id. When the save lands
  // the Node takes its real id; the pop-up keeps its stand-in id as its React
  // key, so a Tag being typed is not thrown away by a remount (real id -> stand-in id).
  popupKeys?: ReadonlyMap<string, string>;
  deleteDialogPinId: string | null;      // Plan 06: smart-delete confirm dialog target
  audioModalPinId: string | null;        // Plan 08: audio-attach modal target pin
  // Plan 03-09: client-side optimistic drag positions. updateNodeAction no longer
  // calls revalidatePath (it caused a full RSC restream / pin-layer remount per
  // drag-end). This map keeps the new coords visible until the next full reload
  // refreshes initialData.nodes.
  optimisticPositions: ReadonlyMap<string, OptimisticPosition>;
  // Plan 03-09: per-pin notes cache. Server Actions for notes save no longer
  // revalidate the route (per-keystroke RSC restream caused interaction bugs),
  // so initialData.nodeNotes is stale until full reload. Without this cache,
  // closing + reopening a popup would lose all notes typed in the current
  // session — initialNotes would fall back to the server's empty NoteRecord.
  // This holds the latest TipTap JSON string per node so popup reopens reflect
  // the in-session edits. Cleared by full page reload (state resets).
  recentNoteText: ReadonlyMap<string, string>;
  // Walkthrough-wide notes drawer cache, parallel reasoning to recentNoteText.
  recentWalkthroughNoteText: string | null;
  // Bug fix (post-Plan 03-09): createNodeAction used to call revalidatePath,
  // which restreams the entire route — re-mounting asset-canvas + every PDF
  // page wrapper. Wrapper remount can change dimensions by a pixel or two,
  // and every percentage-positioned pin visually shifts (the user's "nodes
  // settle two positions after first place + mouse move" report). We now
  // hold newly-created nodes in this client-side map so the new pin renders
  // immediately at the click coords with no route restream. Cleared by full
  // page reload (state resets) — matches the optimisticPositions pattern.
  optimisticNodes: ReadonlyMap<string, NodeRecord>;
  /** Nodes read again since the walk was opened: other people's changes (#827). */
  liveNodes: ReadonlyMap<string, LiveNode>;
  // 03.5-09 polish: per-pin optimistic title. Set on every keystroke in
  // popup-header / pin-sidebar title inputs; merged into effectiveNodes
  // by pin-layer.tsx so popup ↔ sidebar ↔ reopen all see fresh titles
  // without waiting for the (revalidatePath-skipping) server round trip.
  optimisticTitles: ReadonlyMap<string, string>;
  /** Node type changes made this session, keyed by node id (null = no type). */
  optimisticNodeTypeIds: ReadonlyMap<string, string | null>;
  /** Which of the three above the database has, and since when. */
  settledChanges: ReadonlyMap<string, SettledChange>;
  // Phase 03.5-03 (D-11): active toolbar loadout. "default" on first mount; auto-swaps
  // to "table" when the cursor enters a tableCell/tableHeader (selectionUpdate handler
  // in tiptap-toolbar.tsx); swaps to "draw" when the user clicks the Draw button.
  toolbarLoadout: ToolbarLoadout;
  // Phase 03.5-03 (RESEARCH §D): true once the user explicitly chose a loadout
  // (e.g. clicked Draw). While true, auto-swap from selectionUpdate must NOT
  // override the user's choice. Cleared by TOOLBAR_LOADOUT_DONE.
  toolbarLoadoutLockedByUser: boolean;
  // 03.5-09c: per-pin pending photo/video uploads. Drives the popup "Uploading
  // N…" status line + inline error rows. Cleared per-entry on confirm/dismiss;
  // not persisted across reload. Surfaces only photo + video — audio uploads
  // already flow through the AUDIO modal which has its own progress UI.
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>;
  // 03.5-09c: per-pin successfully-finalized MediaRecords waiting for the next
  // route revalidate. `attachMediaAction` calls revalidatePath which often
  // doesn't re-fetch the carousel data in time (server cache + RSC payload),
  // so we hold the freshly-confirmed record here and merge it into
  // effectiveNodeMedia so the carousel updates instantly. Cleared by reload.
  confirmedMedia: ReadonlyMap<string, ReadonlyArray<MediaRecord>>;
  // 03.5-09j: client-side tombstones for optimistic delete. Server actions no
  // longer call revalidatePath (full RSC restream causes pin shift bugs), so
  // when the user deletes a node or media item we keep the id here and
  // pin-layer / carousel filter it out. Cleared by reload.
  deletedNodeIds: ReadonlySet<string>;
  deletedMediaIds: ReadonlySet<string>;
  // Phase 5 Plan 02 — node id currently highlighted by playback because the
  // master-audio playhead is inside its audio_ranges window. Null when no
  // recording is playing or the playhead is in a gap. Drives a visual
  // accent ring on the matching pin (see pin.tsx).
  playbackHighlightedNodeId: string | null;
};

export type PinLayerAction =
  | { type: "PIN_SELECTED"; pinId: string }
  | { type: "PIN_DESELECTED" }
  | {
      type: "MARQUEE_SELECTION_REPLACED";
      pinIds: string[];
      annotationIds?: string[];
      selectionMode?: MarqueeSelectionMode;
      /** The ids on the page an "add" was made on: picks on other pages go. */
      onPage?: ReadonlySet<string> | null;
    }
  /** keepPick: the Node is dragged as one of several, which all stay picked. */
  | { type: "DRAG_STARTED"; pinId: string; keepPick?: true }
  | { type: "DRAG_ENDED" }
  | { type: "TOOL_CHANGED"; tool: ToolId }
  // Plan 05 actions — declared here to keep the reducer single-source-of-truth.
  // POPUP_OPENED is single-popup only — opening a popup closes any other open popup.
  | { type: "POPUP_OPENED"; pinId: string }
  | { type: "POPUP_CLOSED"; pinId: string }
  | { type: "POPUPS_ALL_CLOSED"; keepSelected?: boolean }
  | { type: "PIN_CREATED_OPEN_POPUP"; nodeId: string }
  | { type: "FRESH_NODE_CONSUMED" }
  // Plan 06 actions:
  | { type: "DELETE_DIALOG_OPENED"; pinId: string }
  | { type: "DELETE_DIALOG_CLOSED" }
  // Plan 07 actions:
  | { type: "DRAWER_TOGGLED"; force?: boolean }
  | { type: "SIDEBAR_OPENED"; pinId: string }
  | { type: "SIDEBAR_CLOSED" }
  // Plan 08 actions:
  | { type: "AUDIO_MODAL_OPENED"; pinId: string }
  | { type: "AUDIO_MODAL_CLOSED" }
  // Plan 03-09: optimistic drag positioning (replaces revalidatePath on update).
  | { type: "NODE_POSITION_OPTIMISTIC"; pinId: string; xPct: number; yPct: number }
  // Plan 03-09: cache the most recently saved/typed notes text per pin so
  // popup unmount + reopen retains in-session edits.
  | { type: "NODE_NOTES_OPTIMISTIC"; pinId: string; text: string }
  | { type: "WALKTHROUGH_NOTES_OPTIMISTIC"; text: string }
  // The saved note was read again after someone else's edit (pinId null: the
  // walk's own note), so it shows in place of what was last typed here.
  | { type: "NOTE_READ_LIVE"; pinId: string | null }
  // Bug fix: client-side optimistic add of a newly-created node so the
  // server-side revalidatePath route restream can be skipped (which was
  // causing all pins to visually shift on first place + mouse move).
  | { type: "OPTIMISTIC_NODE_ADDED"; node: NodeRecord }
  | { type: "OPTIMISTIC_NODE_CONFIRMED"; tempId: string; node: NodeRecord }
  | { type: "OPTIMISTIC_NODE_REMOVED"; nodeId: string }
  // Undo of a node delete: lift the client tombstone.
  | { type: "NODE_RESTORED"; nodeId: string }
  | { type: "NODES_READ_LIVE"; nodes: readonly LiveNode[] }
  // This person's change is in the database; null: it gave way to another one.
  | { type: "NODE_CHANGE_SETTLED"; nodeId: string; fields: Parameters<typeof settleNodeChange>[2]; updatedAt: string | null }
  // 03.5-09 polish: optimistic title update — fires on every title-input
  // keystroke so popup-close + reopen, popup → sidebar expand, and
  // sidebar → close + popup reopen all reflect the latest typed title
  // without waiting for the server round-trip. Server save still fires
  // on blur via updateNodeAction; this just keeps the local view in sync.
  | { type: "NODE_TITLE_OPTIMISTIC"; pinId: string; title: string }
  | { type: "NODE_TYPE_OPTIMISTIC"; pinId: string; nodeTypeId: string | null }
  // Phase 03.5-03 (D-11): toolbar loadout transitions.
  // bySelection=true → automatic swap from selectionUpdate (cursor entered a table cell);
  //   ignored when toolbarLoadoutLockedByUser is true so user choice (Draw) wins.
  // bySelection=false / undefined → user-initiated (clicked Draw); locks the loadout.
  | { type: "TOOLBAR_LOADOUT_SET"; loadout: ToolbarLoadout; bySelection?: boolean }
  // Returns to "default" and clears the user-lock so future auto-swaps work.
  | { type: "TOOLBAR_LOADOUT_DONE" }
  // 03.5-09c: photo/video upload lifecycle.
  | {
      type: "MEDIA_UPLOAD_STARTED";
      pinId: string;
      upload: PendingMediaUpload; // localId/fileName/kind/status:"uploading"
    }
  | {
      type: "MEDIA_UPLOAD_FAILED";
      pinId: string;
      localId: string;
      error: string;
    }
  | { type: "MEDIA_UPLOAD_DISMISSED"; pinId: string; localId: string }
  /** Another tab of this browser sent a file that waits here, or removed it. */
  | { type: "MEDIA_WAITING_GONE"; localId: string }
  | { type: "MEDIA_UPLOADED_PENDING_CLEARED"; pinId: string }
  // 03.5-09l: flip a failed entry back to "uploading" — fired by the
  // in-carousel Retry button before re-firing uploadPinMedia. The popup
  // listens for the next FAILED/CONFIRMED to settle the entry.
  | { type: "MEDIA_UPLOAD_RETRY"; pinId: string; localId: string }
  // Offline (KAL-688): kept on this device; uploads when the connection is back.
  | { type: "MEDIA_UPLOAD_WAITING"; pinId: string; localId: string }
  // Confirmed: remove the pending entry AND push the real MediaRecord into
  // confirmedMedia so the carousel sees it instantly.
  | {
      type: "MEDIA_UPLOAD_CONFIRMED";
      pinId: string;
      localId: string;
      record: MediaRecord;
    }
  // 03.5-09j: optimistic tombstones for delete (replaces revalidatePath flow).
  | { type: "NODE_DELETED"; nodeId: string }
  | { type: "ANNOTATION_DELETED"; annotationId: string }
  /** The marks there are now. One picked while it was being saved has its saved id since. */
  | { type: "ANNOTATIONS_AVAILABLE"; annotationIds: readonly string[] }
  | { type: "MEDIA_DELETED"; pinId: string; mediaId: string }
  // Undo of a photo/video/audio delete: lift the tombstone and keep the row
  // visible even if it only lived in confirmedMedia.
  | { type: "MEDIA_RESTORED"; pinId: string; record: MediaRecord }
  // Phase 5 Plan 02 — playback timeline crossing an audio_ranges window.
  // Dispatched by playback-timeline.tsx on the rAF tick when the playhead
  // enters a range; cleared when it leaves all ranges (or when playback pauses).
  | { type: "PLAYBACK_HIGHLIGHTING_NODE"; nodeId: string }
  | { type: "PLAYBACK_HIGHLIGHTING_CLEARED" };

export const INITIAL_PIN_STATE: PinLayerState = {
  selectedPinId: null,
  selectedPinIds: new Set<string>(),
  selectedAnnotationIds: new Set<string>(),
  openPopupIds: new Set<string>(),
  drawerOpen: false,
  sidebarPinId: null,
  activeTool: "select",
  dragPinId: null,
  freshNodeId: null,
  deleteDialogPinId: null,
  audioModalPinId: null,
  optimisticPositions: new Map<string, OptimisticPosition>(),
  recentNoteText: new Map<string, string>(),
  recentWalkthroughNoteText: null,
  optimisticNodes: new Map<string, NodeRecord>(),
  liveNodes: new Map<string, LiveNode>(),
  optimisticTitles: new Map<string, string>(),
  optimisticNodeTypeIds: new Map<string, string | null>(),
  settledChanges: new Map<string, SettledChange>(),
  // Phase 03.5-03 (D-11): start in default loadout; no user lock.
  toolbarLoadout: "default",
  toolbarLoadoutLockedByUser: false,
  pendingMediaUploads: new Map<string, ReadonlyArray<PendingMediaUpload>>(),
  confirmedMedia: new Map<string, ReadonlyArray<MediaRecord>>(),
  deletedNodeIds: new Set<string>(),
  deletedMediaIds: new Set<string>(),
  playbackHighlightedNodeId: null,
};

function firstSetValue(values: ReadonlySet<string>): string | null {
  return values.values().next().value ?? null;
}

export function pinReducer(state: PinLayerState, action: PinLayerAction): PinLayerState {
  switch (action.type) {
    case "PIN_SELECTED":
      return {
        ...state,
        selectedPinId: action.pinId,
        selectedPinIds: new Set([action.pinId]),
        selectedAnnotationIds: new Set<string>(),
      };
    case "PIN_DESELECTED":
      // D-23: empty-canvas click clears selection but does NOT close sidebar/drawer here;
      // popup-close is dispatched separately by Plan 05's overlay handler via POPUPS_ALL_CLOSED.
      return {
        ...state,
        selectedPinId: null,
        selectedPinIds: new Set<string>(),
        selectedAnnotationIds: new Set<string>(),
      };
    case "MARQUEE_SELECTION_REPLACED": {
      const selectionMode = action.selectionMode ?? "replace";
      if (selectionMode === "add") {
        const added = action.pinIds.length + (action.annotationIds?.length ?? 0) > 0;
        const stays = (id: string) => !added || !action.onPage || action.onPage.has(id);
        const selectedPinIds = new Set([...state.selectedPinIds].filter(stays));
        for (const id of action.pinIds) selectedPinIds.add(id);
        const selectedAnnotationIds = new Set([...state.selectedAnnotationIds].filter(stays));
        for (const id of action.annotationIds ?? []) {
          selectedAnnotationIds.add(id);
        }
        return {
          ...state,
          selectedPinId: state.selectedPinId && selectedPinIds.has(state.selectedPinId)
            ? state.selectedPinId
            : firstSetValue(selectedPinIds),
          selectedPinIds,
          selectedAnnotationIds,
          openPopupIds: new Set<string>(),
        };
      }
      if (selectionMode === "subtract") {
        const selectedPinIds = new Set(state.selectedPinIds);
        for (const id of action.pinIds) selectedPinIds.delete(id);
        const selectedAnnotationIds = new Set(state.selectedAnnotationIds);
        for (const id of action.annotationIds ?? []) {
          selectedAnnotationIds.delete(id);
        }
        const selectedPinId =
          state.selectedPinId && selectedPinIds.has(state.selectedPinId)
            ? state.selectedPinId
            : firstSetValue(selectedPinIds);
        return {
          ...state,
          selectedPinId,
          selectedPinIds,
          selectedAnnotationIds,
          openPopupIds: new Set<string>(),
        };
      }
      return {
        ...state,
        selectedPinId: action.pinIds[0] ?? null,
        selectedPinIds: new Set(action.pinIds),
        selectedAnnotationIds: new Set(action.annotationIds ?? []),
        openPopupIds: new Set<string>(),
      };
    }
    case "DRAG_STARTED":
      if (action.keepPick) return { ...state, dragPinId: action.pinId };
      return {
        ...state,
        dragPinId: action.pinId,
        selectedPinId: action.pinId,
        selectedPinIds: new Set([action.pinId]),
        selectedAnnotationIds: new Set<string>(),
      };
    case "DRAG_ENDED":
      return { ...state, dragPinId: null };
    case "TOOL_CHANGED":
      return { ...state, activeTool: action.tool };
    case "POPUP_OPENED":
      // With the side panel open on another Node, the panel follows the
      // clicked Node instead of keeping the old Node's notes up (#1024).
      if (state.sidebarPinId !== null && state.sidebarPinId !== action.pinId) {
        return {
          ...state,
          sidebarPinId: action.pinId,
          openPopupIds: new Set<string>(),
          selectedPinId: action.pinId,
          selectedPinIds: new Set([action.pinId]),
          selectedAnnotationIds: new Set<string>(),
        };
      }
      // Single-popup invariant: opening a popup always closes any other open popup.
      return {
        ...state,
        openPopupIds: new Set<string>([action.pinId]),
        selectedPinId: action.pinId,
        selectedPinIds: new Set([action.pinId]),
        selectedAnnotationIds: new Set<string>(),
      };
    case "POPUP_CLOSED": {
      const next = new Set(state.openPopupIds);
      next.delete(action.pinId);
      const keepSelected = state.sidebarPinId === action.pinId;
      const nextSelectedIds = new Set(state.selectedPinIds);
      if (!keepSelected) nextSelectedIds.delete(action.pinId);
      const nextSelectedPinId =
        !keepSelected && state.selectedPinId === action.pinId
          ? (nextSelectedIds.size === 1 ? [...nextSelectedIds][0]! : null)
          : state.selectedPinId;
      return {
        ...state,
        openPopupIds: next,
        selectedPinId: nextSelectedPinId,
        selectedPinIds: nextSelectedIds,
        pendingMediaUploads: pruneUploadedPendingUploads(
          state.pendingMediaUploads,
          action.pinId,
        ),
        freshNodeId: state.freshNodeId === action.pinId ? null : state.freshNodeId,
      };
    }
    case "POPUPS_ALL_CLOSED": {
      if (action.keepSelected) {
        return {
          ...state,
          openPopupIds: new Set<string>(),
          freshNodeId: null,
        };
      }
      // Phase 03 AC #10: closing popups must not affect the per-node sidebar.
      // Only deselect pins whose popup was actually open so closing popups after
      // MARQUEE_SELECTION_REPLACED preserves marquee/lasso node selections.
      const nextSelectedIds = new Set(state.selectedPinIds);
      for (const closedId of state.openPopupIds) {
        if (state.sidebarPinId !== closedId) {
          nextSelectedIds.delete(closedId);
        }
      }
      const nextSelectedPinId =
        state.selectedPinId && nextSelectedIds.has(state.selectedPinId)
          ? state.selectedPinId
          : firstSetValue(nextSelectedIds);
      return {
        ...state,
        openPopupIds: new Set<string>(),
        freshNodeId: null,
        selectedPinId: nextSelectedPinId,
        selectedPinIds: nextSelectedIds,
      };
    }
    case "PIN_CREATED_OPEN_POPUP": {
      const next = new Set<string>([action.nodeId]);   // D-04: closes other popups
      return {
        ...state,
        openPopupIds: next,
        selectedPinId: action.nodeId,
        selectedPinIds: new Set([action.nodeId]),
        selectedAnnotationIds: new Set<string>(),
        freshNodeId: action.nodeId,
      };
    }
    case "FRESH_NODE_CONSUMED":
      return { ...state, freshNodeId: null };
    case "DRAWER_TOGGLED": {
      const next = action.force !== undefined ? action.force : !state.drawerOpen;
      // D-35 mutex: opening the drawer closes the sidebar.
      return { ...state, drawerOpen: next, sidebarPinId: next ? null : state.sidebarPinId };
    }
    case "SIDEBAR_OPENED":
      // D-35 mutex: opening the sidebar closes the drawer.
      return {
        ...state,
        sidebarPinId: action.pinId,
        selectedPinId: action.pinId,
        selectedPinIds: new Set([action.pinId]),
        drawerOpen: false,
      };
    case "SIDEBAR_CLOSED": {
      if (!state.sidebarPinId) return { ...state, sidebarPinId: null };
      const closedId = state.sidebarPinId;
      const keepPopupSelection = state.openPopupIds.has(closedId);
      const nextSelectedIds = new Set(state.selectedPinIds);
      if (!keepPopupSelection) nextSelectedIds.delete(closedId);
      const nextSelectedPinId =
        !keepPopupSelection && state.selectedPinId === closedId
          ? (nextSelectedIds.size === 1 ? [...nextSelectedIds][0]! : null)
          : state.selectedPinId;
      return {
        ...state,
        sidebarPinId: null,
        selectedPinId: nextSelectedPinId,
        selectedPinIds: nextSelectedIds,
        pendingMediaUploads: pruneUploadedPendingUploads(
          state.pendingMediaUploads,
          closedId,
        ),
      };
    }
    case "DELETE_DIALOG_OPENED":
      return { ...state, deleteDialogPinId: action.pinId };
    case "DELETE_DIALOG_CLOSED":
      return { ...state, deleteDialogPinId: null };
    case "AUDIO_MODAL_OPENED":
      return { ...state, audioModalPinId: action.pinId };
    case "AUDIO_MODAL_CLOSED":
      return { ...state, audioModalPinId: null };
    case "NODE_POSITION_OPTIMISTIC": {
      const next = new Map(state.optimisticPositions);
      next.set(action.pinId, { xPct: action.xPct, yPct: action.yPct });
      return {
        ...state,
        optimisticPositions: next,
        settledChanges: unsettleNodeChange(state.settledChanges, action.pinId, "spot"),
      };
    }
    case "NODE_NOTES_OPTIMISTIC": {
      const next = new Map(state.recentNoteText);
      next.set(action.pinId, action.text);
      return { ...state, recentNoteText: next };
    }
    case "WALKTHROUGH_NOTES_OPTIMISTIC":
      return { ...state, recentWalkthroughNoteText: action.text };
    case "NOTE_READ_LIVE": {
      if (action.pinId === null) return { ...state, recentWalkthroughNoteText: null };
      if (!state.recentNoteText.has(action.pinId)) return state;
      const next = new Map(state.recentNoteText);
      next.delete(action.pinId);
      return { ...state, recentNoteText: next };
    }
    case "OPTIMISTIC_NODE_ADDED": {
      const next = new Map(state.optimisticNodes);
      next.set(action.node.id, action.node);
      return { ...state, optimisticNodes: next };
    }
    case "OPTIMISTIC_NODE_CONFIRMED": {
      return {
        ...state,
        ...confirmOptimisticNode(state, action.tempId, action.node, state.sidebarPinId),
        ...carryStandInWork(state, action.tempId, action.node.id),
      };
    }
    case "OPTIMISTIC_NODE_REMOVED": {
      const next = removeOptimisticNode(state, action.nodeId);
      return {
        ...state,
        ...next,
      };
    }
    case "NODE_TITLE_OPTIMISTIC": {
      const next = new Map(state.optimisticTitles);
      next.set(action.pinId, action.title);
      return {
        ...state,
        optimisticTitles: next,
        settledChanges: unsettleNodeChange(state.settledChanges, action.pinId, "title"),
        freshNodeId: state.freshNodeId === action.pinId ? null : state.freshNodeId,
      };
    }
    case "NODE_TYPE_OPTIMISTIC": {
      const next = new Map(state.optimisticNodeTypeIds);
      next.set(action.pinId, action.nodeTypeId);
      return {
        ...state,
        optimisticNodeTypeIds: next,
        settledChanges: unsettleNodeChange(state.settledChanges, action.pinId, "type"),
      };
    }
    // Phase 03.5-03 (D-11): toolbar loadout transitions.
    case "TOOLBAR_LOADOUT_SET": {
      // Auto-swap (bySelection=true) must NOT override a user-locked loadout —
      // e.g. user clicked Draw, then cursor happens to also be in a table cell;
      // the Draw lock wins until the user explicitly clicks Done (RESEARCH §D).
      if (action.bySelection && state.toolbarLoadoutLockedByUser) return state;
      return {
        ...state,
        toolbarLoadout: action.loadout,
        // Auto-swap leaves the lock alone; user click sets it.
        toolbarLoadoutLockedByUser: action.bySelection ? state.toolbarLoadoutLockedByUser : true,
      };
    }
    case "TOOLBAR_LOADOUT_DONE":
      return { ...state, toolbarLoadout: "default", toolbarLoadoutLockedByUser: false };
    case "MEDIA_UPLOAD_STARTED": {
      return {
        ...state,
        pendingMediaUploads: appendPendingMediaUpload(
          state.pendingMediaUploads,
          action.pinId,
          action.upload,
        ),
      };
    }
    case "MEDIA_UPLOAD_FAILED": {
      return {
        ...state,
        pendingMediaUploads: failPendingMediaUpload(
          state.pendingMediaUploads,
          action.pinId,
          action.localId,
          action.error,
        ),
      };
    }
    case "MEDIA_UPLOAD_DISMISSED": {
      return {
        ...state,
        pendingMediaUploads: dismissPendingMediaUpload(
          state.pendingMediaUploads,
          action.pinId,
          action.localId,
        ),
      };
    }
    case "MEDIA_WAITING_GONE": {
      for (const [pinId, uploads] of state.pendingMediaUploads) {
        if (!uploads.some(({ localId, status }) => localId === action.localId && status === "waiting")) continue;
        return { ...state, pendingMediaUploads: dismissPendingMediaUpload(state.pendingMediaUploads, pinId, action.localId) };
      }
      return state;
    }
    case "MEDIA_UPLOADED_PENDING_CLEARED": {
      return {
        ...state,
        pendingMediaUploads: pruneUploadedPendingUploads(
          state.pendingMediaUploads,
          action.pinId,
        ),
      };
    }
    case "MEDIA_UPLOAD_WAITING": {
      return {
        ...state,
        pendingMediaUploads: waitPendingMediaUpload(
          state.pendingMediaUploads,
          action.pinId,
          action.localId,
        ),
      };
    }
    case "MEDIA_UPLOAD_RETRY": {
      return {
        ...state,
        pendingMediaUploads: retryPendingMediaUpload(
          state.pendingMediaUploads,
          action.pinId,
          action.localId,
        ),
      };
    }
    case "NODE_DELETED": {
      const next = new Set(state.deletedNodeIds);
      next.add(action.nodeId);
      const selectedNext = new Set(state.selectedPinIds);
      selectedNext.delete(action.nodeId);
      return {
        ...state,
        deletedNodeIds: next,
        // Also clear any UI state pointing at the deleted node.
        openPopupIds: state.openPopupIds.has(action.nodeId)
          ? new Set([...state.openPopupIds].filter((id) => id !== action.nodeId))
          : state.openPopupIds,
        selectedPinId: state.selectedPinId === action.nodeId ? null : state.selectedPinId,
        selectedPinIds: selectedNext,
        sidebarPinId: state.sidebarPinId === action.nodeId ? null : state.sidebarPinId,
        deleteDialogPinId:
          state.deleteDialogPinId === action.nodeId ? null : state.deleteDialogPinId,
      };
    }
    case "NODE_RESTORED": {
      const read = state.liveNodes.get(action.nodeId);
      if (!state.deletedNodeIds.has(action.nodeId) && !read?.deleted) return state;
      const next = new Set(state.deletedNodeIds);
      next.delete(action.nodeId);
      return {
        ...state,
        deletedNodeIds: next,
        // It shows at once, also when the database's "deleted" was already read.
        liveNodes: read?.deleted ? new Map(state.liveNodes).set(action.nodeId, { ...read, deleted: false }) : state.liveNodes,
      };
    }
    case "NODES_READ_LIVE":
      return applyLiveNodes(state, action.nodes);
    case "NODE_CHANGE_SETTLED":
      return settleNodeChange(state, action.nodeId, action.fields, action.updatedAt);
    case "ANNOTATIONS_AVAILABLE": {
      const available = new Set(action.annotationIds);
      const renamed = (id: string) => (!available.has(id) && available.has(savedMarkId(id)) ? savedMarkId(id) : id);
      const picked = [...state.selectedAnnotationIds];
      if (picked.every((id) => renamed(id) === id)) return state;
      return { ...state, selectedAnnotationIds: new Set(picked.map(renamed)) };
    }
    case "ANNOTATION_DELETED": {
      const selectedNext = new Set(state.selectedAnnotationIds);
      selectedNext.delete(action.annotationId);
      return { ...state, selectedAnnotationIds: selectedNext };
    }
    case "MEDIA_DELETED": {
      const next = new Set(state.deletedMediaIds);
      next.add(action.mediaId);
      return {
        ...state,
        deletedMediaIds: next,
        // Also drop the row from confirmedMedia so we don't reintroduce a
        // just-deleted optimistic entry on the next render.
        confirmedMedia: deleteConfirmedMedia(
          state.confirmedMedia,
          action.pinId,
          action.mediaId,
        ),
      };
    }
    case "MEDIA_RESTORED": {
      const deleted = new Set(state.deletedMediaIds);
      deleted.delete(action.record.id);
      const confirmed = new Map(state.confirmedMedia);
      const list = confirmed.get(action.pinId) ?? [];
      if (!list.some((media) => media.id === action.record.id)) {
        confirmed.set(action.pinId, [...list, action.record]);
      }
      return { ...state, deletedMediaIds: deleted, confirmedMedia: confirmed };
    }
    case "PLAYBACK_HIGHLIGHTING_NODE":
      // No-op when the same node is already highlighted — keeps reducer
      // dispatches idempotent so the rAF tick path doesn't burn renders.
      if (state.playbackHighlightedNodeId === action.nodeId) return state;
      return { ...state, playbackHighlightedNodeId: action.nodeId };
    case "PLAYBACK_HIGHLIGHTING_CLEARED":
      if (state.playbackHighlightedNodeId === null) return state;
      return { ...state, playbackHighlightedNodeId: null };
    case "MEDIA_UPLOAD_CONFIRMED": {
      const next = confirmPendingMediaUpload({
        pendingMediaUploads: state.pendingMediaUploads,
        confirmedMedia: state.confirmedMedia,
        pinId: action.pinId,
        localId: action.localId,
        record: action.record,
      });
      return {
        ...state,
        ...next,
      };
    }
    default:
      return state;
  }
}

export function usePinReducer(): [PinLayerState, Dispatch<PinLayerAction>] {
  return useReducer(pinReducer, INITIAL_PIN_STATE);
}
