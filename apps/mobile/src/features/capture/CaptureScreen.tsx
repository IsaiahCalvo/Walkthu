import { PdfPlanPreview } from "./PdfPlanPreview";
import { pickPlan, uploadPlan, type SelectedPlan } from "./planUpload";
import { usePlanMarks } from "./usePlanMarks";
import { supabase } from "@/lib/supabase";
import type { DrawTool } from "./marks";
import { hasCaptureSyncIssue } from "./captureSyncStatus";
import { launchImageLibraryAsync } from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Keyboard,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { AudioModule, setAudioModeAsync } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Camera,
  EllipsisVertical,
  PencilLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  ClipboardPaste,
  List,
  Copy,
  MessageSquareText,
  MousePointer2,
  RefreshCw,
  Redo2,
  StickyNote,
  Trash2,
  Undo2,
} from "lucide-react-native";
import { Button, IconButton, SectionLabel, Sheet } from "@/components/ui";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { fonts, radii, radius } from "@/theme";
import { ICON_STROKE, SHEET, VIEWER, pagePillLabel } from "@/phoneLayout";
import { makeStyles, useTheme } from "@/appearance";
import type { Session } from "@supabase/supabase-js";
import {
  buildAudioRange,
  captureWindowForTimestamp,
  levelFromDbfs,
  levelProfileFromSamples,
  nextDefaultNodeTitle,
} from "@walkthrough/shared";
import { createUuid } from "@/lib/ids";
import type {
  LocalWalkthrough,
  LocalNode,
  LocalNodeType,
  LocalNote,
  LocalMediaAsset,
} from "@/storage/localDatabase";
import {
  countPendingUploads,
  createAudioRange,
  createMediaAsset,
  createNode,
  createNote,
  deleteNode,
  deleteNote,
  getLocalAudioRecording,
  listMediaAssets,
  listNodeTypes,
  listNodes,
  listNotes,
  updateNode,
  updateNote,
  cacheFirstFloor,
} from "@/storage/localDatabase";
import {
  copyIntoWalkthroughMedia,
  ensureWalkthroughFolders,
  writeWalkthroughManifest,
} from "@/storage/walkthroughFiles";
import { refreshWalkthroughNodes, refreshWalkthroughPhotos, syncOutbox } from "@/sync/syncQueue";
import {
  keepRecordingTrace,
  mobileDeviceLabel,
  mobileRecordingDeviceId,
} from "@/sync/recordingTraces";
import { isMobileFeatureOn } from "@/lib/releaseChannel";
import { planPageCount, savePlanPagesForOffline } from "@/lib/planImage";
import { pageCountFor } from "@/lib/planPages";
import { TrackerCard } from "@/features/tracker/TrackerCard";
import { CameraCapture } from "./CameraCapture";
import { CategoryChips, DEFAULT_NODE_RING } from "./CategoryChips";
import { PlanView } from "./PlanView";
import { PageCard } from "./PageCard";
import { MediaStrip } from "./MediaStrip";
import { nodeCategoryCounts, nodeListRows, nodePlaceLine, nodeSpot, nodesOnPage, type CategoryFilter } from "./nodeList";
import {
  activeAudioCapture,
  type StopAndKeepResult,
} from "./activeAudioCapture";
import { audioSyncMessage } from "./audioSyncMessage";
import { masterAudioCaptureFailureCopy } from "./masterAudioCapture";

function chooseBackgroundRecording(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      "Allow background recording?",
      "Background recording needs notification access. You can keep Walkthrough open instead.",
      [
        {
          text: "Keep app open",
          style: "cancel",
          onPress: () => resolve(false),
        },
        {
          text: "Allow background",
          onPress: () => resolve(true),
        },
      ],
      {
        cancelable: true,
        onDismiss: () => resolve(false),
      },
    );
  });
}

// Several devices can record one walk (flag multi-device-recording).
// The phone notes how loud the voice is each second, so the clearest device
// can be picked for each stretch with no audio work in the cloud.
const MULTI_DEVICE_RECORDING = isMobileFeatureOn("multi-device-recording");

export function CaptureScreen({
  session,
  walkthrough,
  onClose,
}: {
  session: Session;
  walkthrough: LocalWalkthrough;
  onClose: () => void;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const { width: screenWidth } = useWindowDimensions();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [captureSnapshot, setCaptureSnapshot] = useState(() =>
    activeAudioCapture.getSnapshot(),
  );
  useEffect(
    () =>
      activeAudioCapture.subscribe(() => {
        setCaptureSnapshot(activeAudioCapture.getSnapshot());
      }),
    [],
  );
  const activeRecording =
    captureSnapshot.active &&
    captureSnapshot.active.walkthroughId === walkthrough.id &&
    captureSnapshot.active.ownerId === session.user.id
      ? captureSnapshot.active
      : null;
  const startedAt = activeRecording?.startedAtMs ?? null;
  const [elapsedMs, setElapsedMs] = useState(() =>
    startedAt !== null ? Math.max(0, Date.now() - startedAt) : 0,
  );
  const [nodes, setNodes] = useState<LocalNode[]>([]);
  const [nodeTypes, setNodeTypes] = useState<LocalNodeType[]>([]);
  const [newNodeTypeId, setNewNodeTypeId] = useState<string | null>(null);
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [media, setMedia] = useState<LocalMediaAsset[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [nodeTitle, setNodeTitle] = useState("");
  const [nodeLocation, setNodeLocation] = useState("");
  const suiteOn = isMobileFeatureOn("suite");
  const trackerOn = isMobileFeatureOn("you-are-here");
  const [pageIndex, setPageIndex] = useState(0);
  const [pictureCount, setPictureCount] = useState(0);
  const [planRevision, setPlanRevision] = useState(0);
  const [planCoverage, setPlanCoverage] = useState<{ cached: number; total: number } | null>(null);
  const [pendingUploads, setPendingUploads] = useState<number | null>(null);
  const [floorId, setFloorId] = useState(walkthrough.default_floor_id);
  const [floors, setFloors] = useState<{ id: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pdfPlan, setPdfPlan] = useState<SelectedPlan | null>(null);
  const uploadLock = useRef(false);
  const pendingPreview = useRef<SelectedPlan | null>(null);
  const [callout, setCallout] = useState("");
  const annotations = usePlanMarks(session.user.id, walkthrough.id, floorId, pageIndex, (error) => {
    setSyncMessage(error instanceof Error ? error.message : "Couldn’t save the mark.");
  });

  function finishUpload() {
    pendingPreview.current = null;
    uploadLock.current = false;
    setUploading(false);
    setPdfPlan(null);
  }

  async function loadFloors() {
    const { data, error } = await supabase.from("floors").select("id,name")
      .eq("walkthrough_id", walkthrough.id).is("deleted_at", null).order("level_index").order("id");
    if (!error) setFloors(data ?? []);
  }

  async function completePlanUpload(plan: SelectedPlan, preview?: string) {
    try {
      await syncOutbox(session.user.id);
      const id = await uploadPlan(walkthrough.id, session.user.id, plan, preview);
      await cacheFirstFloor(walkthrough.id, session.user.id, id);
      setFloorId(id);
      void loadFloors();
      setPageIndex(0);
      setPictureCount(0);
      setPlanRevision((revision) => revision + 1);
    } catch (error) {
      Alert.alert("Floor plan upload", error instanceof Error ? error.message : "Couldn’t upload the floor plan.");
    } finally {
      finishUpload();
    }
  }

  async function startPlanUpload() {
    if (uploadLock.current) return;
    uploadLock.current = true;
    setUploading(true);
    setSheet(null);
    try {
      const plan = await pickPlan();
      if (!plan) return finishUpload();
      if (plan.mediaType === "application/pdf") {
        pendingPreview.current = plan;
        setPdfPlan(plan);
      } else {
        await completePlanUpload(plan);
      }
    } catch (error) {
      finishUpload();
      Alert.alert("Floor plan upload", error instanceof Error ? error.message : "Couldn’t open the floor plan.");
    }
  }
  useEffect(() => {
    if (!floorId) return;
    let live = true;
    void planPageCount(floorId).then((count) => {
      if (live) setPictureCount(count);
      // Bring the other pages down now, so they are here when the signal is gone.
      void savePlanPagesForOffline(floorId).then((coverage) => {
        if (live) setPlanCoverage(coverage);
      });
    });
    return () => {
      live = false;
    };
  }, [floorId, planRevision]);
  const [noteText, setNoteText] = useState("");
  const noteWriteInFlight = useRef(false);
  const [savingNote, setSavingNote] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [pullFailures, setPullFailures] = useState<string[]>([]);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ nodeId: string; tag: string; xPct: number; yPct: number; at: number } | null>(null);

  useEffect(() => {
    if (!lastMove) return;
    const timer = setTimeout(() => setLastMove(null), 6000);
    return () => clearTimeout(timer);
  }, [lastMove]);
  const recordingNotice = activeRecording?.notice ?? null;
  const [lastRecordingId, setLastRecordingId] = useState<string | null>(null);
  const startingRecording = captureSnapshot.starting;
  // A quick double tap on Stop must not keep the take twice (#602).
  const stoppingRecording = captureSnapshot.stopping;
  const insets = useSafeAreaInsets();
  const [tool, setTool] = useState<"select" | "node" | DrawTool>("select");
  const [drawTray, setDrawTray] = useState(false);
  const drawTool = tool === "select" || tool === "node" ? undefined : tool;
  const [sheet, setSheet] = useState<"node" | "notes" | "category" | "nodes" | "pages" | "menu" | null>(null);
  const [nodeSearch, setNodeSearch] = useState("");
  const [nodeCategory, setNodeCategory] = useState<CategoryFilter>("all");
  const [planFocus, setPlanFocus] = useState<{ nodeId: string; key: number } | null>(null);

  const recording = activeRecording !== null;
  const activeRecordingId = activeRecording?.recordingId ?? null;
  // This screen's Stop pill covers its own take; any other live take gets
  // the app-wide Stop bar.
  useEffect(() => {
    if (!activeRecordingId) return;
    return activeAudioCapture.claimStopControl(activeRecordingId);
  }, [activeRecordingId]);

  useEffect(() => {
    void bootstrap();
  }, [walkthrough.id]);

  useEffect(() => {
    if (!activeRecording) return;
    setElapsedMs(Math.max(0, Date.now() - activeRecording.startedAtMs));
    const timer = setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - activeRecording.startedAtMs));
      if (MULTI_DEVICE_RECORDING) {
        const status = activeRecording.recorder.getStatus();
        if (typeof status.metering === "number") {
          activeAudioCapture.recordMeteringSample({
            atMs: status.durationMillis,
            level: levelFromDbfs(status.metering),
          });
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeRecording]);

  useEffect(() => {
    if (!recording) return;
    const subscription = AppState.addEventListener("change", (nextState) => {
      void activeAudioCapture
        .handleAppStateChange(nextState)
        .then(async (outcome) => {
          if (!outcome) return;
          if (!outcome.ok) {
            reportStopFailure(outcome);
            return;
          }
          if (mountedRef.current) setElapsedMs(outcome.durationMs);
          await finishKeptRecording(outcome, { waitForSync: false });
        });
    });
    return () => subscription.remove();
  }, [recording]);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  useEffect(() => {
    setNodeTitle(selectedNode?.title ?? "");
  }, [selectedNode?.id, selectedNode?.title]);

  useEffect(() => {
    setNodeLocation(selectedNode?.location ?? "");
  }, [selectedNode?.id, selectedNode?.location]);

  async function bootstrap() {
    await ensureWalkthroughFolders(walkthrough.id);
    await writeWalkthroughManifest(walkthrough.id, walkthrough);
    await reloadLocalContent();
    await refreshFromServer();
    void loadFloors();
  }

  async function reloadLocalContent() {
    setNodes(await listNodes(walkthrough.id, session.user.id));
    setNodeTypes(await listNodeTypes(walkthrough.id, session.user.id));
    setNotes(await listNotes(walkthrough.id, session.user.id));
    setMedia(await listMediaAssets(walkthrough.id, session.user.id));
    setPendingUploads(await countPendingUploads(session.user.id));
  }

  /** Pulls Categories and web edits down; offline, the phone copy stands. */
  async function refreshFromServer() {
    const identity = { userId: session.user.id, walkthroughId: walkthrough.id };
    const [nodesResult, photosResult, marksResult] = await Promise.allSettled([
      refreshWalkthroughNodes(identity),
      refreshWalkthroughPhotos(identity),
      annotations.refresh(),
    ]);
    if (!mountedRef.current) return;
    setPullFailures([
      ...(nodesResult.status === "rejected" ? ["nodes"] : []),
      ...(marksResult.status === "rejected" ? ["marks"] : []),
      ...(photosResult.status === "rejected" ? ["photos"] : []),
    ]);
    await reloadLocalContent();
  }

  function reportStopFailure(outcome: Extract<StopAndKeepResult, { ok: false }>) {
    if (outcome.reason === "missing_uri") {
      Alert.alert(
        outcome.alert ?? "The recorder did not produce a master audio file.",
      );
      return;
    }
    if (outcome.reason === "stop_failed") {
      Alert.alert(
        outcome.alert ?? "Recording could not be stopped. Try tapping Stop again.",
      );
      return;
    }
    if (outcome.reason === "persist_failed") {
      const failure = masterAudioCaptureFailureCopy(outcome.error);
      if (mountedRef.current) setSyncMessage(failure.status);
      Alert.alert(failure.alert);
    }
  }

  async function finishKeptRecording(
    outcome: Extract<StopAndKeepResult, { ok: true }>,
    options: { waitForSync: boolean },
  ) {
    const { capture, durationMs, levelSamples, ownerId, walkthroughId } = outcome;
    if (mountedRef.current) {
      setLastRecordingId(capture.recordingId);
    }
    if (MULTI_DEVICE_RECORDING) {
      await keepRecordingTrace({
        recordingId: capture.recordingId,
        walkthroughId,
        deviceId: await mobileRecordingDeviceId(),
        deviceLabel: mobileDeviceLabel({
          os: Platform.OS,
          isPad: Platform.OS === "ios" && Platform.isPad,
        }),
        levelProfile: levelProfileFromSamples(levelSamples, durationMs),
        keptAt: new Date().toISOString(),
      }).catch(() => undefined);
    }
    if (mountedRef.current) {
      setSyncMessage(
        audioSyncMessage(await getLocalAudioRecording(capture.recordingId)),
      );
    }
    const syncPromise = syncOutbox(ownerId).catch(() => undefined);
    if (!options.waitForSync) {
      void syncPromise;
      return;
    }
    await syncPromise;
    if (mountedRef.current) {
      setSyncMessage(
        audioSyncMessage(await getLocalAudioRecording(capture.recordingId)),
      );
    }
  }

  async function startRecording() {
    const started = await activeAudioCapture.start({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      platform: Platform.OS === "android" ? "android" : "ios",
      androidApiLevel: Platform.OS === "android" ? Platform.Version : 0,
      requestMicrophonePermission: () =>
        AudioModule.requestRecordingPermissionsAsync(),
      chooseBackgroundRecording,
      requestNotificationPermission: () =>
        PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        ),
      configureAudioMode: ({ allowsBackgroundRecording }) =>
        setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          allowsBackgroundRecording,
        }),
    });
    if (!started.executed) return;
    if (!started.result.ok) {
      Alert.alert(started.result.alert);
      return;
    }
    setElapsedMs(0);
  }

  async function stopRecording() {
    // Only the stop and the local keep sit behind the guard; the upload
    // below can wait on the network and must not hold the button.
    const kept = await stopAndKeepRecording();
    if (!kept) return;
    await finishKeptRecording(kept, { waitForSync: true });
  }

  async function stopAndKeepRecording(): Promise<
    Extract<StopAndKeepResult, { ok: true }> | null
  > {
    const stopped = await activeAudioCapture.stopAndKeep();
    if (!stopped.executed) return null;
    if (!stopped.result.ok) {
      reportStopFailure(stopped.result);
      return null;
    }
    if (mountedRef.current) {
      setElapsedMs(stopped.result.durationMs);
    }
    return stopped.result;
  }

  async function handleBack() {
    const outcome = await activeAudioCapture.handleBack(onClose);
    if (!outcome) return;
    if (!outcome.ok) {
      reportStopFailure(outcome);
      return;
    }
    await finishKeptRecording(outcome, { waitForSync: false });
  }

  async function addNodeAt(xPct: number, yPct: number) {
    if (!floorId) {
      Alert.alert("This walkthrough has no plan yet. Add one on the web, then pull down on the list.");
      return;
    }
    const id = await createNode({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      floorId: floorId,
      title: nextNodeTitle(nodes),
      pageIndex,
      xPct,
      yPct,
      recordingMs: elapsedMs,
      nodeTypeId: newNodeTypeId,
    });
    setSelectedNodeId(id);
    await reloadLocalContent();
  }

  async function saveNote(closeAfterSave = false) {
    const text = noteText.trim();
    if (!text || noteWriteInFlight.current) return;
    noteWriteInFlight.current = true;
    setSavingNote(true);
    try {
      if (selectedNoteId) {
        await updateNote({ id: selectedNoteId, ownerId: session.user.id, walkthroughId: walkthrough.id, text });
      } else {
        await createNote({ ownerId: session.user.id, walkthroughId: walkthrough.id, nodeId: selectedNodeId, text });
      }
      cancelNoteEditing();
      Keyboard.dismiss();
      if (closeAfterSave) setSheet(null);
    } catch {
      Alert.alert("Couldn’t save note", "Your draft is still here. Try saving it again.");
      return;
    } finally {
      noteWriteInFlight.current = false;
      setSavingNote(false);
    }
    try {
      await reloadLocalContent();
    } catch {
      setSyncMessage("Note saved on this device. Pull to refresh the list.");
    }
  }

  function closeNotes() {
    if (noteWriteInFlight.current) return;
    cancelNoteEditing();
    Keyboard.dismiss();
    setSheet(null);
  }

  function hasUnsavedNote() {
    const text = noteText.trim();
    return Boolean(text && text !== notes.find((note) => note.id === selectedNoteId)?.text.trim());
  }

  async function setSelectedNodeCategory(nodeTypeId: string | null) {
    if (!selectedNode || selectedNode.node_type_id === nodeTypeId) return;
    await updateNode({
      id: selectedNode.id,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      nodeTypeId,
    });
    await reloadLocalContent();
  }

  async function moveNode(node: LocalNode, xPct: number, yPct: number) {
    const before = nodeSpot(node);
    await updateNode({
      id: node.id,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      xPct,
      yPct,
    });
    await reloadLocalContent();
    setLastMove({ nodeId: node.id, tag: node.title, ...before, at: Date.now() });
  }

  // Undo puts the Node back with a new edit; it never rewinds the sync queue.
  async function undoLastMove() {
    const move = lastMove;
    if (!move) return;
    setLastMove(null);
    await updateNode({
      id: move.nodeId,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      xPct: move.xPct,
      yPct: move.yPct,
    });
    await reloadLocalContent();
  }

  async function saveSelectedNodeLocation() {
    if (!selectedNode) return;
    const next = nodeLocation.trim() || null;
    if (next === (selectedNode.location ?? null)) return;
    await updateNode({
      id: selectedNode.id,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      location: next,
    });
    await reloadLocalContent();
  }

  async function renameSelectedNode() {
    if (!selectedNode || !nodeTitle.trim()) return;
    await updateNode({
      id: selectedNode.id,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      title: nodeTitle,
    });
    await reloadLocalContent();
  }

  function confirmDeleteSelectedNode() {
    if (!selectedNode) return;
    Alert.alert(
      "Delete node?",
      "Its linked notes and media will also be removed when this change syncs.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void removeSelectedNode(selectedNode.id),
        },
      ],
    );
  }

  async function removeSelectedNode(nodeId: string) {
    await deleteNode({
      id: nodeId,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
    });
    setSelectedNodeId(null);
    setSelectedNoteId(null);
    setNoteText("");
    await reloadLocalContent();
  }

  function selectNoteForEditing(note: LocalNote) {
    setSelectedNoteId(note.id);
    setSelectedNodeId(note.node_id);
    setNoteText(note.text);
  }

  function cancelNoteEditing() {
    setSelectedNoteId(null);
    setNoteText("");
  }

  function confirmDeleteSelectedNote() {
    if (!selectedNoteId) return;
    Alert.alert("Delete note?", "This note will be removed when changes sync.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => void removeSelectedNote(selectedNoteId),
      },
    ]);
  }

  async function removeSelectedNote(noteId: string) {
    await deleteNote({
      id: noteId,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
    });
    setSelectedNoteId(null);
    setNoteText("");
    await reloadLocalContent();
  }

  async function copySelectedNote() {
    const selectedNote =
      notes.find((note) => note.id === selectedNoteId) ??
      notes.find((note) => note.node_id === selectedNodeId) ??
      notes[0];
    if (selectedNote) {
      await Clipboard.setStringAsync(selectedNote.text);
    }
  }

  async function pasteNoteText() {
    setNoteText(await Clipboard.getStringAsync());
  }

  function chooseMediaSource() {
    Alert.alert("Add media", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Camera", onPress: () => setCameraOpen(true) },
      { text: "Photo library", onPress: () => void pickPhoto() },
    ]);
  }

  async function pickPhoto() {
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"] });
      const photo = result.assets?.[0];
      if (!photo) return;
      const jpeg = await manipulateAsync(photo.uri, [], { format: SaveFormat.JPEG, compress: 0.85 });
      await handleCameraCapture({ uri: jpeg.uri, kind: "photo" });
    } catch (error) {
      Alert.alert("Couldn’t add photo", error instanceof Error ? error.message : "Try choosing the photo again.");
    }
  }

  async function handleCameraCapture(input: { uri: string; kind: "photo" | "video" }) {
    const recordingSnapshot = activeRecording
      ? (() => {
          const recorderStatusMs =
            activeRecording.recorder.getStatus().durationMillis;
          const recordingOffsetMs = Math.max(
            0,
            Math.round(
              recorderStatusMs > 0
                ? recorderStatusMs
                : Date.now() - activeRecording.startedAtMs,
            ),
          );
          return {
            recordingId: activeRecording.recordingId,
            recordingOffsetMs,
          };
        })()
      : null;

    const filename = `${input.kind}-${Date.now()}.${input.kind === "photo" ? "jpg" : "mp4"}`;
    const copiedPath = await copyIntoWalkthroughMedia({
      walkthroughId: walkthrough.id,
      sourceUri: input.uri,
      kind: input.kind,
      filename,
    });
    const mediaAssetId = await createMediaAsset({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      nodeId: selectedNodeId,
      kind: input.kind,
      localPath: copiedPath,
      capturedAtMs: Date.now(),
    });

    if (recordingSnapshot) {
      const context = captureWindowForTimestamp({
        capturedAtMs: recordingSnapshot.recordingOffsetMs,
        recordingDurationMs: Math.max(
          recordingSnapshot.recordingOffsetMs + 15_000,
          1,
        ),
        beforeMs: 15_000,
        afterMs: 15_000,
      });
      const range = buildAudioRange({
        id: createUuid(),
        walkthroughId: walkthrough.id,
        recordingId: recordingSnapshot.recordingId,
        nodeId: selectedNodeId,
        mediaAssetId,
        startMs: context.startMs,
        endMs: Math.max(context.endMs, context.startMs + 1),
      });
      await createAudioRange({
        id: range.id,
        ownerId: session.user.id,
        walkthroughId: range.walkthroughId,
        recordingId: range.recordingId,
        nodeId: range.nodeId,
        mediaAssetId: range.mediaAssetId,
        startMs: range.startMs,
        endMs: range.endMs ?? range.startMs + 1,
        durationMs: range.durationMs ?? undefined,
      });
    }

    setCameraOpen(false);
    setMedia(await listMediaAssets(walkthrough.id, session.user.id));
    setPendingUploads(await countPendingUploads(session.user.id));
  }

  async function runSync() {
    const result = await syncOutbox(session.user.id);
    setPendingUploads(await countPendingUploads(session.user.id));
    setPlanRevision((previous) => previous + 1);
    if (result.outcome !== "offline" && result.outcome !== "aborted") {
      await refreshFromServer();
    }
    if (lastRecordingId) {
      setSyncMessage(
        audioSyncMessage(await getLocalAudioRecording(lastRecordingId)),
      );
      return;
    }
    if (result.outcome === "offline") {
      setSyncMessage("Offline. Changes remain queued.");
    } else if (result.outcome === "aborted") {
      setSyncMessage("Sync paused because the signed-in account changed.");
    } else if (result.deadLettered > 0) {
      setSyncMessage("Some queued changes need attention.");
    } else if (result.failed > 0) {
      setSyncMessage("Some changes couldn't sync and remain queued to retry.");
    } else if (result.delayed > 0) {
      setSyncMessage("Some changes are waiting to retry.");
    } else {
      setSyncMessage(`Synced ${result.synced} change(s).`);
    }
  }

  const pageNodes = nodes.filter(
    (node) => node.page_index === pageIndex && (!node.floor_id || node.floor_id === floorId),
  );
  const pageCount = pageCountFor(pictureCount, nodes);
  const otherPageNodes = nodes.length - pageNodes.length;
  const newCategory = nodeTypes.find((nodeType) => nodeType.id === newNodeTypeId) ?? null;
  const walkthroughMedia = media.filter((item) => !item.node_id);
  const selectedMedia = selectedNodeId ? media.filter((item) => item.node_id === selectedNodeId) : [];
  const selectedNotes = notes.filter((note) => (selectedNodeId ? note.node_id === selectedNodeId : !note.node_id));

  function goToPage(next: number) {
    setSelectedNodeId(null);
    setSheet(null);
    setPageIndex(Math.min(Math.max(next, 0), pageCount - 1));
  }

  function tapNode(node: LocalNode) {
    setSelectedNodeId(node.id);
    setSelectedNoteId(null);
    setNoteText("");
    setSheet("node");
  }

  const mediaCount = (nodeId: string) => media.filter((item) => item.node_id === nodeId).length;
  const noteCount = (nodeId: string) => notes.filter((note) => note.node_id === nodeId).length;
  const categoryCounts = nodeCategoryCounts(nodes, nodeTypes, floorId);
  // A Category with no Nodes left falls back to all, so the list never sits empty for no reason.
  const activeNodeCategory =
    nodeCategory === "all" || categoryCounts.some((row) => row.id === nodeCategory) ? nodeCategory : "all";
  const nodeRows = nodeListRows(nodes, nodeTypes, floorId, nodeSearch, activeNodeCategory);

  // The plan keeps its room below a found Node until the Node sheet has slid
  // away, so the view is restored after the sheet, not under it mid-slide.
  const nodeSheetUp = sheet === "node" && Boolean(selectedNode);
  const [nodeSheetWasUp, setNodeSheetWasUp] = useState(nodeSheetUp);
  const [nodeSheetLeaving, setNodeSheetLeaving] = useState(false);
  if (nodeSheetUp !== nodeSheetWasUp) {
    setNodeSheetWasUp(nodeSheetUp);
    setNodeSheetLeaving(!nodeSheetUp);
  }
  useEffect(() => {
    if (!nodeSheetLeaving) return;
    // In case the slide never reports its end (it was cut short).
    const timer = setTimeout(() => setNodeSheetLeaving(false), SHEET.closeMs + 200);
    return () => clearTimeout(timer);
  }, [nodeSheetLeaving]);

  // Inside an open sheet, a first or last photo or note, a late place row, or
  // a changed count glides the rows and the sheet's top edge to their new
  // places instead of jumping (native collapse time, lib/motion.ts).
  const reduceMotion = useReduceMotion();
  const sheetShape =
    sheet === "node"
      ? [
          selectedNodeId,
          selectedMedia.length > 0,
          selectedNotes.length,
          Boolean(suiteOn && selectedNode && nodePlaceLine(selectedNode)),
        ].join(":")
      : sheet === "nodes"
        ? [nodeRows.length, categoryCounts.length > 1].join(":")
        : "";
  useLayoutGlide(sheetShape, reduceMotion, sheet ?? "");

  function openNodeList() {
    setNodeSearch("");
    setSheet("nodes");
  }

  function openFromList(node: LocalNode) {
    Keyboard.dismiss();
    setPageIndex(Math.min(Math.max(node.page_index, 0), Math.max(pageCount - 1, 0)));
    tapNode(node);
    setPlanFocus({ nodeId: node.id, key: Date.now() });
  }

  function tapPage(xPct: number, yPct: number) {
    if (tool === "node") {
      void addNodeAt(xPct, yPct);
      return;
    }
    setSelectedNodeId(null);
  }

  function openNotes() {
    setSelectedNoteId(null);
    setNoteText("");
    setSheet("notes");
  }

  return (
    <SafeAreaView edges={["left", "right"]} style={styles.screen}>
      {/* Survey's phone viewer header: Back, the page pill between its arrows,
          Undo, Redo, then the one action (Survey's Share; Walkthru's Sync). No title. */}
      <View style={[styles.topBar, { paddingTop: insets.top }]}>
        <IconButton
          label="Back to documents"
          disabled={stoppingRecording}
          onPress={() => void handleBack()}
          style={styles.headerButton}
        >
          <ChevronLeft size={VIEWER.headerGlyph + 3} color={colors.ink} strokeWidth={ICON_STROKE} />
        </IconButton>
        <View style={styles.pageNav}>
          <IconButton
            label="Previous page"
            disabled={pageIndex === 0}
            onPress={() => goToPage(pageIndex - 1)}
            style={styles.pageArrow}
          >
            <ChevronLeft size={16} color={colors.ink} strokeWidth={ICON_STROKE} />
          </IconButton>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Page ${pageIndex + 1} of ${Math.max(pageCount, 1)}. Show all pages`}
            onPress={() => setSheet("pages")}
            hitSlop={8}
            style={({ pressed }) => [styles.pageButton, pressed && styles.pressed]}
          >
            <Text style={styles.pageText}>{pagePillLabel(pageIndex, pageCount)}</Text>
            <View style={styles.pageDivider} />
            <View style={styles.pageChevron}>
              <ChevronDown size={12} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
            </View>
          </Pressable>
          <IconButton
            label="Next page"
            disabled={pageIndex >= pageCount - 1}
            onPress={() => goToPage(pageIndex + 1)}
            style={styles.pageArrow}
          >
            <ChevronRight size={16} color={colors.ink} strokeWidth={ICON_STROKE} />
          </IconButton>
        </View>
        <IconButton label="Undo markup" disabled={!annotations.history.undo.length}
          onPress={() => annotations.restoreHistory("undo")} style={styles.headerButton}>
          <Undo2 size={VIEWER.undoGlyph + 2} color={colors.ink} strokeWidth={ICON_STROKE} />
        </IconButton>
        <IconButton label="Redo markup" disabled={!annotations.history.redo.length}
          onPress={() => annotations.restoreHistory("redo")} style={styles.headerButton}>
          <Redo2 size={VIEWER.undoGlyph + 2} color={colors.ink} strokeWidth={ICON_STROKE} />
        </IconButton>
        <IconButton label="Sync now" onPress={() => void runSync()} style={styles.headerButton}>
          <RefreshCw size={VIEWER.headerGlyph} color={colors.ink} strokeWidth={ICON_STROKE} />
        </IconButton>
      </View>

      {/* Survey's tool strip: a 36px band under the header while a draw tool is chosen. */}
      {drawTray ? (
        <ScrollView horizontal style={styles.strip} contentContainerStyle={styles.stripContent}
          showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {(["pen", "line", "arrow", "callout", "eraser"] as const).map((entry) => {
            const selected = entry === tool;
            return (
              <Pressable key={entry} accessibilityRole="button" accessibilityLabel={entry}
                accessibilityState={{ selected }} hitSlop={8} onPress={() => setTool(entry)}
                style={({ pressed }) => [styles.stripChip, selected && styles.stripChipSelected, pressed && styles.pressed]}>
                <Text style={[styles.stripText, selected && styles.stripTextSelected]}>
                  {entry[0]!.toUpperCase() + entry.slice(1)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {hasCaptureSyncIssue(pullFailures.length, pendingUploads, planCoverage) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLiveRegion="polite"
          onPress={() => void runSync()}
          style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12 }}
        >
          <Text style={styles.noticeText}>
            {[
              planCoverage?.total ? `${planCoverage.cached}/${planCoverage.total} plan pages saved` : null,
              pendingUploads ? `${pendingUploads} uploads queued for this account` : null,
              pullFailures.length ? `Couldn’t refresh ${pullFailures.join(" or ")}. Showing saved data` : null,
              "Retry",
            ].filter(Boolean).join(" · ")}
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.body}>
        {/* Survey's 36px phone rail: 28px glyph chips, the chosen one in accent ink only. */}
        <View style={styles.rail}>
          <ScrollView style={styles.grow} contentContainerStyle={styles.railContent} showsVerticalScrollIndicator={false}>
            <IconButton style={styles.railButton} label="Select" active={tool === "select"} onPress={() => { setTool("select"); setDrawTray(false); }}>
              <MousePointer2 size={VIEWER.railGlyph} color={tool === "select" ? colors.accent : colors.inkSoft} strokeWidth={ICON_STROKE} />
            </IconButton>
            <IconButton style={styles.railButton} label="Place nodes" active={tool === "node"} onPress={() => { setTool("node"); setDrawTray(false); }}>
              <CirclePlus size={VIEWER.railGlyph} color={tool === "node" ? colors.accent : colors.inkSoft} strokeWidth={ICON_STROKE} />
            </IconButton>
            <IconButton style={styles.railButton} label="Draw" active={Boolean(drawTool)}
              onPress={() => { setDrawTray(!drawTray); setTool(drawTray ? "select" : "pen"); }}>
              <PencilLine size={VIEWER.railGlyph} color={drawTool ? colors.accent : colors.inkSoft} strokeWidth={ICON_STROKE} />
            </IconButton>
            <View style={styles.railRule} />
            <IconButton style={styles.railButton} label="Photo or video" onPress={chooseMediaSource}>
              <Camera size={VIEWER.railGlyph} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
            </IconButton>
            <IconButton style={styles.railButton} label="Notes" onPress={openNotes}>
              <StickyNote size={VIEWER.railGlyph} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
            </IconButton>
            <IconButton style={styles.railButton} label="All nodes" active={sheet === "nodes"} onPress={openNodeList}>
              <List size={VIEWER.railGlyph} color={sheet === "nodes" ? colors.accent : colors.inkSoft} strokeWidth={ICON_STROKE} />
            </IconButton>
          </ScrollView>
          {/* Survey pins More at the foot of the rail. */}
          <View style={styles.railFoot}>
            <IconButton style={styles.railButton} label="Capture menu" active={sheet === "menu"} onPress={() => setSheet("menu")}>
              <EllipsisVertical size={VIEWER.railGlyph} color={sheet === "menu" ? colors.accent : colors.inkSoft} strokeWidth={ICON_STROKE} />
            </IconButton>
          </View>
        </View>
        <View style={styles.grow}>
        <PlanView
          key={`${floorId}:${pageIndex}`}
          uploading={uploading}
          onUpload={() => void startPlanUpload()}
          drawTool={drawTool}
          marks={annotations.visible}
          onDraw={(points, width, height) => {
            if (drawTool) annotations.draw(drawTool, points, width, height);
            if (drawTool === "callout") setCallout("");
          }}
          floorId={floorId}
          pageIndex={pageIndex}
          nodes={pageNodes}
          nodeTypes={nodeTypes}
          selectedNodeId={selectedNodeId}
          onTapPage={tapPage}
          placingPins={tool === "node"}
          revision={planRevision}
          onTapNode={tapNode}
          onMoveNode={(node, xPct, yPct) => void moveNode(node, xPct, yPct)}
          focus={nodeSheetUp || nodeSheetLeaving ? planFocus : null}
        />
        </View>
        {/* Over the plan, not above it, so the plan does not jump when it comes and goes. */}
        {lastMove ? (
          <View style={[styles.notice, styles.undoNotice]}>
            <Text style={[styles.noticeText, styles.grow]} numberOfLines={1}>
              Moved {lastMove.tag}.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Undo moving ${lastMove.tag}`}
              hitSlop={10}
              onPress={() => void undoLastMove()}
              style={({ pressed }) => [styles.undoButton, pressed && styles.pressed]}
            >
              <Text style={styles.undoText}>Undo</Text>
            </Pressable>
          </View>
        ) : tool === "node" || syncMessage || recordingNotice || otherPageNodes > 0 ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText} numberOfLines={2}>
              {tool === "node"
                ? `Tap the plan to place a ${newCategory ? newCategory.name : "node"}.`
                : recordingNotice ?? syncMessage ?? `${otherPageNodes} node${otherPageNodes === 1 ? " is" : "s are"} on other pages.`}
            </Text>
          </View>
        ) : null}
      </View>

      {pdfPlan ? <PdfPlanPreview plan={pdfPlan} onReady={(preview) => {
        if (pendingPreview.current !== pdfPlan) return;
        pendingPreview.current = null;
        setPdfPlan(null);
        void completePlanUpload(pdfPlan, preview);
      }} onError={() => {
        if (pendingPreview.current !== pdfPlan) return;
        finishUpload();
        Alert.alert("Floor plan upload", "Couldn’t prepare the PDF preview.");
      }} /> : null}

      <Sheet visible={sheet === "menu"} title="Capture" onClose={() => setSheet(null)}>
        <Button label="Upload Floor Plan (PDF or Image)" kind="primary" disabled={uploading}
          onPress={() => void startPlanUpload()} />
        {floors.length > 1 ? <SectionLabel>Floor plans</SectionLabel> : null}
        {floors.length > 1 ? floors.map((floor) => (
          <Button key={floor.id} label={floor.name} disabled={floor.id === floorId} onPress={() => {
            setFloorId(floor.id);
            setPageIndex(0);
            setPictureCount(0);
            setSheet(null);
          }} />
        )) : null}
      </Sheet>
      <Sheet visible={annotations.draft !== null} title="Callout" onClose={() => annotations.setDraft(null)}
        footer={<Button label="Add callout" kind="primary" disabled={!callout.trim()} onPress={() => {
          if (!annotations.draft) return;
          annotations.create("callout", annotations.draft, callout.trim());
          annotations.setDraft(null);
        }} />}>
        <TextInput accessibilityLabel="Callout text" value={callout} onChangeText={setCallout}
          multiline maxLength={4000} autoFocus placeholder="Callout text" placeholderTextColor={colors.inkMuted}
          style={{ minHeight: 64, color: colors.ink }} />
      </Sheet>

      {trackerOn ? <TrackerCard walkthroughId={walkthrough.id} recording={recording} /> : null}

      {/* Survey's phone dock: a 36px band with a glyph button on each side and
          the pill in the middle. Walkthru's right side is Record: the field
          app's main job, so it keeps its words. */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + VIEWER.dockMinInset }]}>
        <View style={styles.dockSide}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Notes, ${notes.length}`}
            hitSlop={8}
            onPress={openNotes}
            style={({ pressed }) => [styles.notesButton, pressed && styles.glyphPressed]}
          >
            <MessageSquareText size={VIEWER.dockGlyph} color={colors.ink} strokeWidth={ICON_STROKE} />
            {notes.length > 0 ? <Text style={styles.notesCount}>{notes.length}</Text> : null}
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Category for new nodes"
          hitSlop={7}
          onPress={() => setSheet("category")}
          style={({ pressed }) => [styles.categoryPill, pressed && styles.pressed]}
        >
          <View style={[styles.swatch, { borderColor: newCategory?.color ?? colors.inkMuted }]} />
          <Text style={styles.categoryText} numberOfLines={1}>
            {newCategory?.name ?? "No category"}
          </Text>
          <ChevronDown size={12} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
        </Pressable>

        <View style={[styles.dockSide, styles.dockSideEnd]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={recording ? "Stop recording" : "Start recording"}
            disabled={startingRecording || stoppingRecording}
            hitSlop={7}
            onPress={recording ? stopRecording : startRecording}
            style={({ pressed }) => [
              styles.recordPill,
              recording && styles.recordPillOn,
              pressed && (recording ? styles.recordPillOnPressed : styles.pressed),
              (startingRecording || stoppingRecording) && styles.dim,
            ]}
          >
            <View style={[styles.recordDot, recording && styles.recordDotOn]} />
            <Text style={styles.recordText} numberOfLines={1}>
              {stoppingRecording
                ? "Stopping…"
                : recording
                  ? `${formatElapsed(elapsedMs)}  Stop`
                  : startingRecording
                    ? "Starting…"
                    : "Record"}
            </Text>
          </Pressable>
        </View>
      </View>

      <Sheet
        visible={nodeSheetUp}
        onExited={() => setNodeSheetLeaving(false)}
        title={selectedNode ? selectedNode.title : "Node"}
        onClose={() => {
          void renameSelectedNode();
          void saveSelectedNodeLocation();
          setSheet(null);
        }}
        footer={
          <>
            <Button label="Add media" onPress={chooseMediaSource} icon={<Camera size={16} color={colors.ink} />} style={styles.grow} />
            <Button label="Note" onPress={() => setSheet("notes")} icon={<StickyNote size={16} color={colors.ink} />} style={styles.grow} />
            <Button label="Delete" kind="danger" onPress={confirmDeleteSelectedNode} style={styles.grow} />
          </>
        }
      >
        <SectionLabel>Tag</SectionLabel>
        <TextInput
          value={nodeTitle}
          onChangeText={setNodeTitle}
          onBlur={() => void renameSelectedNode()}
          onSubmitEditing={() => void renameSelectedNode()}
          placeholder="Tag, such as C-1-01"
          placeholderTextColor={colors.inkMuted}
          keyboardAppearance={theme}
          style={styles.input}
        />
        {selectedNode ? (
          <CategoryChips
            label="Category"
            nodeTypes={nodeTypes}
            selectedId={selectedNode.node_type_id}
            onSelect={(nodeTypeId) => void setSelectedNodeCategory(nodeTypeId)}
          />
        ) : null}
        {selectedMedia.length > 0 ? (
          <>
            <SectionLabel>Media · {selectedMedia.length}</SectionLabel>
            <MediaStrip media={selectedMedia} />
          </>
        ) : null}
        {suiteOn && selectedNode && nodePlaceLine(selectedNode) ? (
          <>
            <SectionLabel>Building, Wing, Floor</SectionLabel>
            <Text style={styles.placeLine}>{nodePlaceLine(selectedNode)}</Text>
          </>
        ) : null}
        {suiteOn ? (
          <>
            <SectionLabel>Location</SectionLabel>
            <TextInput
              value={nodeLocation}
              onChangeText={setNodeLocation}
              onBlur={() => void saveSelectedNodeLocation()}
              onSubmitEditing={() => void saveSelectedNodeLocation()}
              placeholder="Room or area"
              placeholderTextColor={colors.inkMuted}
              keyboardAppearance={theme}
              maxLength={200}
              style={styles.input}
            />
          </>
        ) : null}
        {selectedNotes.length > 0 ? (
          <>
            <SectionLabel>Notes</SectionLabel>
            {selectedNotes.map((note) => (
              <Pressable
                key={note.id}
                onPress={() => {
                  selectNoteForEditing(note);
                  setSheet("notes");
                }}
                style={({ pressed }) => [styles.noteRow, pressed && styles.pressed]}
              >
                <Text style={styles.noteText}>{note.text}</Text>
              </Pressable>
            ))}
          </>
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet === "notes"}
        title={selectedNoteId ? "Edit note" : selectedNode ? `Notes · ${selectedNode.title}` : "Notes"}
        onClose={() => {
          if (noteWriteInFlight.current) return;
          if (!hasUnsavedNote()) return closeNotes();
          Alert.alert("Discard draft?", "Your changes to this note will be lost.", [
            { text: "Keep editing", style: "cancel" },
            { text: "Discard", style: "destructive", onPress: closeNotes },
          ]);
        }}
        onDone={() => {
          if (hasUnsavedNote()) void saveNote(true);
          else closeNotes();
        }}
        footer={
          <>
            <Button
              label={selectedNoteId ? "Save" : "Add note"}
              kind="primary"
              onPress={() => void saveNote()}
              disabled={savingNote || !noteText.trim()}
              style={styles.grow}
            />
            <IconButton label="Paste" onPress={() => void pasteNoteText()}>
              <ClipboardPaste size={19} color={colors.ink} strokeWidth={1.75} />
            </IconButton>
            <IconButton label="Copy" onPress={() => void copySelectedNote()}>
              <Copy size={19} color={colors.ink} strokeWidth={1.75} />
            </IconButton>
            {selectedNoteId ? (
              <IconButton label="Delete note" onPress={confirmDeleteSelectedNote}>
                <Trash2 size={19} color={colors.danger} strokeWidth={1.75} />
              </IconButton>
            ) : null}
          </>
        }
      >
        <TextInput
          multiline
          editable={!savingNote}
          value={noteText}
          onChangeText={setNoteText}
          placeholder={selectedNode ? `A note for ${selectedNode.title}` : "A note for the whole walkthrough"}
          placeholderTextColor={colors.inkMuted}
          keyboardAppearance={theme}
          style={[styles.input, styles.noteInput]}
        />
        {!selectedNode && walkthroughMedia.length > 0 ? (
          <>
            <SectionLabel>Walkthrough media · {walkthroughMedia.length}</SectionLabel>
            <MediaStrip media={walkthroughMedia} />
          </>
        ) : null}
        {notes.length > 0 ? <SectionLabel>All notes</SectionLabel> : null}
        {notes.map((note) => {
          const node = nodes.find((n) => n.id === note.node_id);
          return (
            <Pressable
              key={note.id}
              onPress={() => selectNoteForEditing(note)}
              style={({ pressed }) => [
                styles.noteRow,
                selectedNoteId === note.id && styles.noteRowSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.noteWhere}>{node ? node.title : "Whole walkthrough"}</Text>
              <Text style={styles.noteText}>{note.text}</Text>
            </Pressable>
          );
        })}
      </Sheet>

      <Sheet visible={sheet === "nodes"} title={`Nodes · ${nodeListRows(nodes, nodeTypes, floorId).length}`} onClose={() => setSheet(null)}>
        <TextInput
          value={nodeSearch}
          onChangeText={setNodeSearch}
          placeholder="Find a Tag, Category or Location"
          placeholderTextColor={colors.inkMuted}
          keyboardAppearance={theme}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          accessibilityLabel="Find a node"
          style={styles.input}
        />
        {categoryCounts.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityRole="radiogroup"
            accessibilityLabel="Show Category"
            contentContainerStyle={styles.filterRow}
          >
            {[{ id: "all" as CategoryFilter, name: "All", color: null as string | null, count: categoryCounts.reduce((sum, row) => sum + row.count, 0) }, ...categoryCounts].map(
              (choice) => {
                const selected = choice.id === activeNodeCategory;
                return (
                  <Pressable
                    key={choice.id ?? "none"}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${choice.name}, ${choice.count}`}
                    onPress={() => setNodeCategory(choice.id)}
                    style={({ pressed }) => [styles.filterChip, selected && styles.filterChipSelected, pressed && styles.pressed]}
                  >
                    {choice.color ? <View style={[styles.swatch, { borderColor: choice.color }]} /> : null}
                    <Text style={styles.filterChipText}>{choice.name}</Text>
                    <Text style={styles.filterChipCount}>{choice.count}</Text>
                  </Pressable>
                );
              },
            )}
          </ScrollView>
        ) : null}
        {nodeRows.length === 0 ? (
          <Text style={styles.sheetNote}>
            {nodeSearch.trim()
              ? `No node matches "${nodeSearch.trim()}".`
              : "No nodes yet. Pick Place nodes, then tap the plan."}
          </Text>
        ) : (
          <View>
            {nodeRows.map(({ node, category, page }) => {
              const detail = [category?.name ?? "No category", node.location].filter(Boolean).join(" · ");
              return (
                <Pressable
                  key={node.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${node.title}, ${detail}${pageCount > 1 ? `, page ${page}` : ""}`}
                  onPress={() => openFromList(node)}
                  style={({ pressed }) => [styles.nodeRow, pressed && styles.pressed]}
                >
                  <View style={[styles.swatch, { borderColor: category?.color ?? DEFAULT_NODE_RING }]} />
                  <View style={styles.nodeRowText}>
                    <Text style={styles.nodeRowTitle} numberOfLines={1}>
                      {node.title}
                    </Text>
                    <Text style={styles.nodeRowDetail} numberOfLines={1}>
                      {detail}
                    </Text>
                  </View>
                  {mediaCount(node.id) > 0 ? (
                    <View style={styles.nodeRowCount} accessibilityLabel={`${mediaCount(node.id)} photos or videos`}>
                      <Camera size={13} color={colors.inkMuted} strokeWidth={1.75} />
                      <Text style={styles.nodeRowCountText}>{mediaCount(node.id)}</Text>
                    </View>
                  ) : null}
                  {noteCount(node.id) > 0 ? (
                    <View style={styles.nodeRowCount} accessibilityLabel={`${noteCount(node.id)} notes`}>
                      <StickyNote size={13} color={colors.inkMuted} strokeWidth={1.75} />
                      <Text style={styles.nodeRowCountText}>{noteCount(node.id)}</Text>
                    </View>
                  ) : null}
                  {pageCount > 1 ? <Text style={styles.nodeRowPage}>p. {page}</Text> : null}
                  <ChevronRight size={16} color={colors.inkMuted} strokeWidth={1.75} />
                </Pressable>
              );
            })}
          </View>
        )}
      </Sheet>

      <Sheet visible={sheet === "pages"} title={`Pages · ${pageCount}`} onClose={() => setSheet(null)}>
        {floorId ? (
          <View style={styles.pageGrid}>
            {Array.from({ length: pageCount }, (_, index) => (
              <PageCard
                key={index}
                floorId={floorId!}
                pageIndex={index}
                width={Math.floor((screenWidth - 32 - 10) / 2)}
                nodes={nodesOnPage(nodes, floorId, index)}
                nodeTypes={nodeTypes}
                current={index === pageIndex}
                onPress={() => goToPage(index)}
              />
            ))}
          </View>
        ) : null}
      </Sheet>

      <Sheet visible={sheet === "category"} title="Category for new nodes" onClose={() => setSheet(null)}>
        {nodeTypes.length === 0 ? (
          <Text style={styles.sheetNote}>This walkthrough has no Categories yet. Add a Template on the web.</Text>
        ) : (
          <CategoryChips
            label="New nodes get"
            nodeTypes={nodeTypes}
            selectedId={newNodeTypeId}
            onSelect={(id) => {
              setNewNodeTypeId(id);
              setTool("node");
              setSheet(null);
            }}
          />
        )}
      </Sheet>

      {cameraOpen ? (
        <CameraCapture onCapture={handleCameraCapture} onClose={() => setCameraOpen(false)} />
      ) : null}
    </SafeAreaView>
  );
}

/** Same default as the web (node-default-title.ts) and create_node_with_auto_name. */
export function nextNodeTitle(nodes: readonly { title?: string | null }[]) {
  return nextDefaultNodeTitle(nodes);
}

function formatElapsed(ms: number) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

const useStyles = makeStyles((colors) => ({
  pageNav: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  pageArrow: { minWidth: 28, minHeight: 44 },
  // Survey's page pill: 112px, 10px corners, "n / N" in 600 11 with even digits.
  pageButton: {
    width: VIEWER.pagePillWidth,
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: VIEWER.pagePillRadius,
    backgroundColor: colors.paper,
    overflow: "hidden",
  },
  pageDivider: { width: 1, alignSelf: "stretch", backgroundColor: colors.rule },
  pageChevron: { width: 36, alignItems: "center", justifyContent: "center" },
  pageGrid: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 10 },
  pageText: { flex: 1, textAlign: "center", fontFamily: fonts.semibold, fontSize: 11, letterSpacing: -0.1, color: colors.ink, fontVariant: ["tabular-nums"] },
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: VIEWER.headerMinHeight,
    paddingHorizontal: 2,
    backgroundColor: colors.paper,
    borderBottomWidth: 1,
    borderColor: colors.rule,
  },
  headerButton: { width: 44, height: 44 },
  strip: {
    flexGrow: 0,
    height: VIEWER.stripHeight,
    backgroundColor: colors.paper,
    borderBottomWidth: 1,
    borderColor: colors.paperDeep,
  },
  stripContent: { alignItems: "center", gap: 4, paddingHorizontal: 8 },
  stripChip: { height: 22, justifyContent: "center", paddingHorizontal: 8, borderRadius: radii.chip },
  stripChipSelected: { backgroundColor: colors.paperRaised2 },
  stripText: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkSoft },
  stripTextSelected: { fontFamily: fonts.semibold, color: colors.ink },
  body: { flex: 1, flexDirection: "row" },
  // Survey's phone rail: narrow, on the panel colour, beside the darker ground the plan sits on.
  rail: {
    width: VIEWER.railWidth,
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: colors.paper,
    borderRightWidth: 1,
    borderColor: colors.rule,
  },
  railContent: { alignItems: "center", gap: VIEWER.railGap, paddingVertical: 7 },
  railButton: {
    minWidth: VIEWER.railChip,
    minHeight: VIEWER.railChip,
    width: VIEWER.railChip,
    height: VIEWER.railChip,
    borderRadius: VIEWER.railChipRadius,
  },
  railRule: { width: 20, height: 1, backgroundColor: colors.rule, marginVertical: 2 },
  railFoot: { alignItems: "center", paddingVertical: 7, borderTopWidth: 1, borderColor: colors.rule },
  notice: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  noticeText: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkSoft },
  filterRow: { gap: 6, paddingVertical: 2 },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: radii.chip,
    borderWidth: 1,
    borderColor: colors.rule,
  },
  filterChipSelected: { borderColor: colors.paperRaised2, backgroundColor: colors.paperRaised2 },
  filterChipText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  filterChipCount: { fontFamily: fonts.mono, fontSize: 12, color: colors.inkMuted },
  undoNotice: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  undoButton: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius },
  undoText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  bottomBar: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: (VIEWER.dockBar - VIEWER.hubPillHeight) / 2,
    minHeight: VIEWER.dockBar,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  dockSide: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", minHeight: VIEWER.hubPillHeight },
  dockSideEnd: { justifyContent: "flex-end" },
  // Survey's hub pill: at least 124 by 30, 15px corners, an edge outline, 600 12.
  categoryPill: {
    minWidth: VIEWER.hubPillMinWidth,
    maxWidth: 176,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: VIEWER.hubPillHeight,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: VIEWER.hubPillHeight / 2,
    backgroundColor: colors.paper,
  },
  swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, backgroundColor: "#ffffff" },
  categoryText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  recordPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: VIEWER.hubPillHeight,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: VIEWER.hubPillHeight / 2,
  },
  recordPillOn: { borderColor: colors.danger, backgroundColor: colors.dangerTint },
  recordPillOnPressed: { backgroundColor: colors.dangerTintPressed },
  pressed: { backgroundColor: colors.pressed },
  glyphPressed: { transform: [{ scale: 0.88 }] },
  recordDot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: colors.danger },
  recordDotOn: { width: 8, height: 8, borderRadius: 1 },
  recordText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink, fontVariant: ["tabular-nums"] },
  dim: { opacity: 0.55 },
  notesButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minWidth: VIEWER.dockSideButton,
    height: VIEWER.dockSideButton,
  },
  notesCount: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted, fontVariant: ["tabular-nums"] },
  grow: { flex: 1 },
  input: {
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paperDeep,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  noteInput: { minHeight: 96, textAlignVertical: "top" },
  noteRow: {
    gap: 3,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
  },
  noteRowSelected: { borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: 10 },
  noteWhere: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  noteText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  nodeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  nodeRowText: { flex: 1, minWidth: 0, gap: 2 },
  // Survey's sheet rows: title 500 14, meta 500 12 in text-3.
  nodeRowTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  nodeRowDetail: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  placeLine: { fontFamily: fonts.regular, fontSize: 15, color: colors.inkSoft },
  nodeRowCount: { flexDirection: "row", alignItems: "center", gap: 3 },
  nodeRowCountText: { fontFamily: fonts.mono, fontSize: 12, color: colors.inkMuted },
  nodeRowPage: { fontFamily: fonts.mono, fontSize: 12, color: colors.inkSoft },
  sheetNote: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkMuted },
}));
