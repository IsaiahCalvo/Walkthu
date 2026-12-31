"use client";

import { publishPhoneDockWorkspace, readPhoneDockHub, usePhoneDockShown } from "../phone-dock-store";
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { BeforeCommit } from "../before-commit";
import { viewerScopeForId } from "../viewer-scope";
import { beginPanelGlide, type PanelGlide } from "@/lib/panel-glide";
import { usePhoneWidth } from "../use-phone-width";
import { SIDE_PANEL_WIDTH } from "../side-rail-look";
import { useSidePanelRoom } from "../side-panel-room";
import { usePanelsOverlay } from "@/lib/phone-layout";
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
import { fetchAhead } from "@/lib/fetch-ahead";
import { DeferredTipTapEditor, loadNotesEditor } from "./deferred-tiptap-editor";
import {
  GlobalWorkspaceRail,
  RAIL_CLOSED_WIDTH,
  RAIL_OPEN_WIDTH,
  type WorkspaceTab,
} from "./global-workspace-rail";
import { GlobalWorkspaceAudioTab, type AudioPlayRequest } from "./global-workspace-audio-tab";
import { GlobalWorkspaceMediaTab } from "./global-workspace-media-tab";
import { GlobalWorkspaceMeetingNotesTab } from "./global-workspace-meeting-notes-tab";
import { GlobalWorkspacePendingRecordings } from "./global-workspace-pending-recordings";
import { usePendingRecordings } from "./use-pending-recordings";
import type { NodeMediaListProps } from "./node-media-list";
import { useGlobalWorkspaceAudio } from "./use-global-workspace-audio";
import { useGlobalWorkspaceNotes } from "./use-global-workspace-notes";
import { NoteConflictBanner } from "./note-conflict-banner";
import { AccountNeededNote } from "@/components/device/account-needed-note";
import { useIsDeviceFile } from "../viewer-mode";

const RAIL_ROOT_ID = "viewer-notes-rail-root";

export type GlobalWorkspacePanelProps = {
  walkthroughId: string;
  open: boolean;
  notes: NoteRecord | null;
  notesLoaded?: boolean;
  globalMedia: MediaRecord[];
  onNodes?: NodeMediaListProps;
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
  onRestoreRecording?: (recordingId: string, recording?: AudioRecordingRecord | null) => void;
  railControls?: ReactElement<{ railOpen?: boolean }> | null;
  portalRootId?: string;
};

export function GlobalWorkspacePanel({
  walkthroughId,
  open,
  notes,
  notesLoaded,
  globalMedia,
  onNodes,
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
  onRestoreRecording,
  railControls,
  portalRootId = RAIL_ROOT_ID,
}: GlobalWorkspacePanelProps) {
  // A PDF opened with no account has no notes, media or recordings to show.
  const deviceFile = useIsDeviceFile();
  const {
    content,
    handleNotesChange,
    conflict,
    resolvingConflict,
    conflictActionError,
    handleKeepBoth,
    handleSaveMyDraft,
    handleDiscardMyDraft,
  } = useGlobalWorkspaceNotes({
    walkthroughId,
    notes,
    recentText,
    notesLoaded,
    dispatch,
  });
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("notes");
  const [playRequest, setPlayRequest] = useState<AudioPlayRequest | null>(null);
  const waitingRecordings = usePendingRecordings(walkthroughId);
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
    showRecordingId: playRequest?.recordingId ?? null,
    onDeleteRecording,
    onRestoreRecording,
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
      // One sheet at a time on a phone: the hub (published only there)
      // shuts as the workspace rises.
      readPhoneDockHub(walkthroughId)?.setOpen(false);
      setActiveTab("media");
      dispatch({ type: "DRAWER_TOGGLED", force: true });
    });
  }, [dispatch, walkthroughId]);

  // "Dropped at 3:04" on a Node: show that recording and play from there.
  useEffect(() => {
    return addWalkthroughEventListener("walkthrough.recording.play", ({ detail }) => {
      if (detail.walkthroughId !== walkthroughId) return;
      readPhoneDockHub(walkthroughId)?.setOpen(false);
      setPlayRequest({ recordingId: detail.recordingId, ms: detail.ms, untilMs: detail.untilMs });
      setActiveTab("audio");
      dispatch({ type: "DRAWER_TOGGLED", force: true });
    });
  }, [dispatch, walkthroughId]);

  // On a phone the open panel covers the drawing rather than pushing it.
  // useLayoutEffect widens the rail container synchronously before paint so
  // the first click into the panel is never clipped or intercepted by the canvas (#378).
  // The width lives on this viewer's own root (viewer-scope.ts), so another
  // drawing tab's rail never moves this one's canvas. What it moves takes
  // its new room at once and glides over from its old place on the panel
  // time (lib/panel-glide.ts); nothing animates `right` or `width`.
  const isPhone = usePhoneWidth();
  // A desktop window too narrow for the panel's room (Slide Over, a window
  // dragged narrow): the strip keeps its room and the open panel covers the
  // drawing, as on a phone, so the drawing column never drops to nothing.
  const overlay = usePanelsOverlay();
  const width = isPhone ? "0px" : open && !overlay ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH;
  useSidePanelRoom(walkthroughId, open && !isPhone, SIDE_PANEL_WIDTH, () => dispatch({ type: "DRAWER_TOGGLED", force: false }));
  const glideRef = useRef<PanelGlide | null>(null);
  const measureBefore = () => {
    glideRef.current = beginPanelGlide(viewerScopeForId(portalRootId));
  };
  useLayoutEffect(() => {
    const measured = glideRef.current;
    glideRef.current = null;
    const scope = viewerScopeForId(portalRootId);
    if (!scope) return;
    if (scope.style.getPropertyValue("--notes-rail-width") === width) return;
    // The first write matches the viewer's own default (viewer-room.css),
    // so there is nothing to glide from on mount.
    const glide = scope.style.getPropertyValue("--notes-rail-width")
      ? (measured ?? beginPanelGlide(scope))
      : null;
    scope.style.setProperty(
      "--notes-rail-width",
      width,
    );
    glide?.play();
  }, [width, portalRootId]);
  // Cleared only when the rail goes: clearing it between two widths would
  // hide the old width from the glide above.
  useLayoutEffect(() => {
    const scope = viewerScopeForId(portalRootId);
    return () => {
      scope?.style.removeProperty("--notes-rail-width");
    };
  }, [portalRootId]);

  // The phone dock's right button opens and shuts this rail (Survey's dock
  // opens its own work panel there); while a dock shows, the rail's own
  // floating opener steps aside (phone-dock-store.ts).
  useEffect(() => {
    publishPhoneDockWorkspace(walkthroughId, {
      open,
      setOpen: (next) => dispatch({ type: "DRAWER_TOGGLED", force: next }),
    });
  }, [dispatch, open, walkthroughId]);
  useEffect(() => () => publishPhoneDockWorkspace(walkthroughId, null), [walkthroughId]);
  const dockShown = usePhoneDockShown(walkthroughId);

  // Notes, on a Node too, then open for the first time with no internet.
  useEffect(() => (deviceFile ? undefined : fetchAhead([loadNotesEditor])), [deviceFile]);

  function openTab(tabId: WorkspaceTab) {
    setActiveTab(tabId);
    if (!open) dispatch({ type: "DRAWER_TOGGLED", force: true });
  }

  const rail = (
    <GlobalWorkspaceRail
      open={open}
      activeTab={activeTab}
      phoneDockShown={dockShown}
      railControls={railControls}
      onOpenChange={(nextOpen) => {
        setPlayRequest(null);
        dispatch({ type: "DRAWER_TOGGLED", force: nextOpen });
      }}
      onSelectTab={(tabId) => {
        setPlayRequest(null);
        if (open) {
          setActiveTab(tabId);
        } else {
          openTab(tabId);
        }
      }}
    >
      {deviceFile ? (
        <AccountNeededNote>
          Notes, media, audio and summaries are part of a walkthrough in an account.
        </AccountNeededNote>
      ) : (
        <>
        {activeTab === "notes" ? (
          <div
            className="flex h-full flex-col overflow-y-auto p-3"
            onPointerDown={(event) => event.stopPropagation()}
          >
            {conflict ? (
              <NoteConflictBanner
                conflict={conflict}
                busy={resolvingConflict}
                error={conflictActionError}
                onKeepBoth={handleKeepBoth}
                onSaveMyDraft={handleSaveMyDraft}
                onDiscardMyDraft={handleDiscardMyDraft}
              />
            ) : null}
            {/* Never shorter than its note: a line drawn at its foot ran through the words (KAL-1018). */}
            <div className="shrink-0 grow basis-auto">
              <DeferredTipTapEditor
                content={content}
                placeholder="Notes for the whole walkthrough. Type anything you want to remember."
                label="Walkthrough notes"
                density="full"
                onChange={handleNotesChange}
                toolbarLoadout={toolbarLoadout}
                toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                dispatch={dispatch}
              />
            </div>
          </div>
        ) : null}

        {activeTab === "media" ? (
          <GlobalWorkspaceMediaTab
            walkthroughId={walkthroughId}
            globalMedia={globalMedia}
            onNodes={onNodes}
          />
        ) : null}

        {activeTab === "audio" ? (
          <>
            <div className="px-3 pt-3 empty:hidden">
              <GlobalWorkspacePendingRecordings walkthroughId={walkthroughId} />
            </div>
            <GlobalWorkspaceAudioTab
              {...audioWorkspace.audioTab}
              hasWaitingRecording={waitingRecordings.length > 0}
              playRequest={playRequest}
              onPlayRequestStarted={() => setPlayRequest(null)}
            />
          </>
        ) : null}

        {activeTab === "actions" ? (
          <GlobalWorkspaceMeetingNotesTab
            walkthroughId={walkthroughId}
            completedRecordingCount={audioWorkspace.completedRecordings.length}
            recordingIndex={audioWorkspace.recordingIndex}
            startedAt={audioWorkspace.selectedRecording?.started_at}
            selectedInsight={audioWorkspace.selectedInsight}
            selectedActionItems={audioWorkspace.selectedActionItems}
            transcriptText={audioWorkspace.transcriptText}
            summaryRetry={audioWorkspace.summaryRetry}
            toolbarLoadout={toolbarLoadout}
            toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
            dispatch={dispatch}
            onRecordingIndexChange={audioWorkspace.setRecordingIndex}
            onMeetingNotesSaved={audioWorkspace.handleMeetingNotesSaved}
          />
        ) : null}
        </>
      )}
    </GlobalWorkspaceRail>
  );

  if (!portalTarget) return null;
  return createPortal(
    <>
      <BeforeCommit change={width} read={measureBefore} />
      {rail}
    </>,
    portalTarget,
  );
}
