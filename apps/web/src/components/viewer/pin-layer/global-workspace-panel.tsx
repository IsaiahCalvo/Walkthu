"use client";

import { useEffect, useLayoutEffect, useState, type Dispatch, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  MediaRecord,
  NoteRecord,
  TranscriptRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
} from "@/lib/walkthroughs";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import { DeferredNotesEditor } from "../../notes/deferred-notes-editor";
import { preloadNotesEditor } from "../../notes/preload-notes-editor";
import {
  GlobalWorkspaceRail,
  RAIL_CLOSED_WIDTH,
  RAIL_OPEN_WIDTH,
  type WorkspaceTab,
} from "./global-workspace-rail";
import { readOpeningChrome } from "../opening-chrome-state";
import { GlobalWorkspaceAudioTab } from "./global-workspace-audio-tab";
import { GlobalWorkspaceMediaTab } from "./global-workspace-media-tab";
import { GlobalWorkspaceMeetingNotesTab } from "./global-workspace-meeting-notes-tab";
import { useGlobalWorkspaceAudio } from "./use-global-workspace-audio";
import { useGlobalWorkspaceNotes } from "./use-global-workspace-notes";

const RAIL_ROOT_ID = "viewer-notes-rail-root";

export type GlobalWorkspacePanelProps = {
  walkthroughId: string;
  open: boolean;
  notes: NoteRecord | null;
  globalMedia: MediaRecord[];
  recentText?: string | null;
  dispatch: Dispatch<PinLayerAction>;
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  accountPlan?: AccountPlan;
  transcriptionMode?: UserPreferences["transcriptionMode"];
  audioRecordings: AudioRecordingRecord[];
  latestCompletedRecording: AudioRecordingRecord | null;
  hasActiveRecording: boolean;
  transcripts: TranscriptRecord[];
  transcriptCues: TranscriptCueRecord[];
  transcriptInsights: TranscriptInsightRecord[];
  actionItems: ActionItemRecord[];
  /** Called after a recording is successfully soft-deleted server-side so the
   * parent viewer can drop it from its merged list without a route refresh. */
  onDeleteRecording?: (recordingId: string) => void;
  railControls?: ReactElement<{ railOpen?: boolean }> | null;
  portalRootId?: string;
};

export function GlobalWorkspacePanel({
  walkthroughId,
  open,
  notes,
  globalMedia,
  recentText,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  accountPlan = "free",
  transcriptionMode = "auto",
  audioRecordings,
  latestCompletedRecording,
  hasActiveRecording,
  transcripts,
  transcriptCues,
  transcriptInsights,
  actionItems,
  onDeleteRecording,
  railControls,
  portalRootId = RAIL_ROOT_ID,
}: GlobalWorkspacePanelProps) {
  const { content, handleNotesChange, documentId, saveState, saveError, retrySave, flushSave } = useGlobalWorkspaceNotes({
    walkthroughId,
    notes,
    recentText,
    dispatch,
  });
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [openingChoice] = useState(() => readOpeningChrome(walkthroughId));
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(openingChoice.right ?? "notes");
  useEffect(() => {
    if (openingChoice.right) dispatch({ type: "DRAWER_TOGGLED", force: true });
  }, [dispatch, openingChoice]);
  const notesActive = open && activeTab === "notes";
  const mediaActive = open && activeTab === "media";
  const [openedMediaWalkthroughId, setOpenedMediaWalkthroughId] = useState<string | null>(mediaActive ? walkthroughId : null);
  if (mediaActive && openedMediaWalkthroughId !== walkthroughId) setOpenedMediaWalkthroughId(walkthroughId);
  // A visited Notes session retains its viewport and history while the rail hides it.
  const [openedNotesDocumentId, setOpenedNotesDocumentId] = useState<string | null>(
    notesActive ? documentId : null,
  );
  if (notesActive && openedNotesDocumentId !== documentId) {
    setOpenedNotesDocumentId(documentId);
  }
  const activeAudioWorkspaceTab =
    open && (activeTab === "audio" || activeTab === "actions") ? activeTab : null;
  const audioWorkspace = useGlobalWorkspaceAudio({
    activeTab: activeAudioWorkspaceTab,
    walkthroughId,
    accountPlan,
    transcriptionMode,
    audioRecordings,
    latestCompletedRecording,
    hasActiveRecording,
    transcripts,
    transcriptCues,
    transcriptInsights,
    actionItems,
    onDeleteRecording,
  });

  useEffect(() => {
    queueMicrotask(() => {
      setPortalTarget(document.getElementById(portalRootId));
    });
  }, [portalRootId]);

  useEffect(() => {
    return addWalkthroughEventListener("walkthrough.global-media.open", (event) => {
      const detail = event.detail;
      if (detail?.walkthroughId && detail.walkthroughId !== walkthroughId) return;
      setActiveTab("media");
      dispatch({ type: "DRAWER_TOGGLED", force: true });
    });
  }, [dispatch, walkthroughId]);

  useLayoutEffect(() => {
    if (!portalTarget) return;
    // Retained, hidden viewers must not resize another document's open rail.
    const scope = portalTarget.closest<HTMLElement>('[data-testid="walkthrough-viewer"]') ?? portalTarget;
    scope.style.setProperty(
      "--notes-rail-width",
      open ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH,
    );
    return () => {
      scope.style.removeProperty("--notes-rail-width");
    };
  }, [open, portalTarget]);

  function openTab(tabId: WorkspaceTab) {
    setActiveTab(tabId);
    if (!open) dispatch({ type: "DRAWER_TOGGLED", force: true });
  }

  const rail = (
    <GlobalWorkspaceRail
      open={open}
      activeTab={activeTab}
      railControls={railControls}
      onTabIntent={(tabId) => {
        if (tabId === "notes") void preloadNotesEditor().catch(() => {});
      }}
      onOpenChange={(nextOpen) => {
        dispatch({ type: "DRAWER_TOGGLED", force: nextOpen });
      }}
      onSelectTab={(tabId) => {
        if (open) {
          setActiveTab(tabId);
        } else {
          openTab(tabId);
        }
      }}
    >
      {openedNotesDocumentId === documentId ? (
        <div
          data-testid="global-workspace-notes"
          data-notes-shortcut-scope
          hidden={!notesActive}
          className={notesActive ? "flex h-full min-h-0 min-w-0 flex-col overflow-hidden" : "hidden"}
        >
          <DeferredNotesEditor
            mediaScope={{walkthroughId,nodeId:null}}
            scopeLabel="General Notes"
            active={notesActive}
            content={content}
            documentId={documentId}
            saveState={saveState}
            saveError={saveError}
            onRetrySave={retrySave}
            onFlushSave={flushSave}
            placeholder="Notes for the whole walkthrough - type anything you want to remember."
            density="full"
            onChange={handleNotesChange}
            toolbarLoadout={toolbarLoadout}
            toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
            dispatch={dispatch}
          />
        </div>
      ) : null}

      {openedMediaWalkthroughId === walkthroughId ? (
        <div hidden={!mediaActive} className={mediaActive ? "min-w-0" : "hidden"}>
          <GlobalWorkspaceMediaTab
            key={walkthroughId}
            active={mediaActive}
            walkthroughId={walkthroughId}
            globalMedia={globalMedia}
          />
        </div>
      ) : null}

      {open && activeTab === "audio" ? (
        <GlobalWorkspaceAudioTab {...audioWorkspace.audioTab} />
      ) : null}

      {open && activeTab === "actions" ? (
        <GlobalWorkspaceMeetingNotesTab
          walkthroughId={walkthroughId}
          completedRecordingCount={audioWorkspace.completedRecordings.length}
          recordingIndex={audioWorkspace.recordingIndex}
          startedAt={audioWorkspace.selectedRecording?.started_at}
          selectedInsight={audioWorkspace.selectedInsight}
          selectedActionItems={audioWorkspace.selectedActionItems}
          transcriptText={audioWorkspace.transcriptText}
          toolbarLoadout={toolbarLoadout}
          toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
          dispatch={dispatch}
          onRecordingIndexChange={audioWorkspace.setRecordingIndex}
          onMeetingNotesSaved={audioWorkspace.handleMeetingNotesSaved}
        />
      ) : null}
    </GlobalWorkspaceRail>
  );

  if (!portalTarget) return null;
  return createPortal(
    rail,
    portalTarget,
  );
}
