import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import type { Session } from "@supabase/supabase-js";
import { buildAudioRange, captureWindowForTimestamp } from "@walkthrough/shared";
import type { LocalWalkthrough, LocalNode, LocalNote } from "@/storage/localDatabase";
import {
  createMediaAsset,
  createNode,
  createNote,
  deleteNode,
  deleteNote,
  getLocalAudioRecording,
  listNodes,
  listNotes,
  updateNode,
  updateNote,
} from "@/storage/localDatabase";
import {
  copyIntoWalkthroughMedia,
  ensureWalkthroughFolders,
  writeWalkthroughManifest,
} from "@/storage/walkthroughFiles";
import { syncOutbox } from "@/sync/syncQueue";
import { CameraCapture } from "./CameraCapture";
import { IndoorCaptureSession } from "./IndoorCaptureSession";
import { NativeViewerHost } from "./NativeViewerHost";
import { mobileAppUrl } from "@/lib/env";
import { prepareUnbrokeredCameraUse } from "../../../modules/walkthu-camera-handoff";
import { createIndoorFeatureProcessor } from "./indoor-capture-controller";
import { CaptureCameraOwner, type CaptureCameraLease, type CaptureCameraMode } from "./capture-camera-owner";
import { getIndoorCaptureView } from "../../../modules/walkthu-indoor-capture";
import {
  runRecordingStartOnce,
  startMasterAudioRecording,
} from "./audioRecordingStartup";
import { audioSyncMessage } from "./audioSyncMessage";
import {
  masterAudioCaptureFailureCopy,
  persistMasterAudioCapture,
} from "./masterAudioCapture";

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

export function CaptureScreen({
  session,
  walkthrough,
  onClose,
}: {
  session: Session;
  walkthrough: LocalWalkthrough;
  onClose: () => void;
}) {
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    extension: ".m4a",
  });
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [nodes, setNodes] = useState<LocalNode[]>([]);
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [nodeTitle, setNodeTitle] = useState("");
  const [noteText, setNoteText] = useState("");
  const [camera, setCamera] = useState<CaptureCameraLease | null>(null);
  const [cameraOwner] = useState(() => new CaptureCameraOwner());
  const [indoorAvailable, setIndoorAvailable] = useState(false);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const indoorProcessor = useMemo(() => createIndoorFeatureProcessor(), []);
  const scopeKey = JSON.stringify([session.user.id, walkthrough.id]);
  const cameraMode = camera !== null && camera.scopeKey === scopeKey ? camera.mode : null;
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [recordingNotice, setRecordingNotice] = useState<string | null>(null);
  const [lastRecordingId, setLastRecordingId] = useState<string | null>(null);
  const [startingRecording, setStartingRecording] = useState(false);
  const recordingStartInFlightRef = useRef(false);

  const recording = startedAt !== null;

  // Retire the old committed scope before any passive effects or queued async continuation.
  useLayoutEffect(() => {
    cameraOwner.changeScope(scopeKey);
    setCamera(null);
    return () => cameraOwner.changeScope(null);
  }, [cameraOwner, scopeKey]);

  useEffect(() => {
    try { setIndoorAvailable(Platform.OS === "android" && getIndoorCaptureView() !== null); }
    catch { setIndoorAvailable(false); }
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") { cameraOwner.retire(); setCamera(null); }
    });
    return () => { subscription.remove(); };
  }, [cameraOwner, scopeKey]);

  function openCamera(mode: CaptureCameraMode) {
    if (mode === "indoor" && !indoorAvailable) return;
    if (AppState.currentState !== "active") return;
    if (mode === "media") {
      try {
        if (!prepareUnbrokeredCameraUse()) {
          Alert.alert("Camera is closing", "Try again when the tracking camera has finished closing.");
          return;
        }
      } catch {
        Alert.alert("Camera unavailable", "The previous camera could not be released. Close tracking and try again.");
        return;
      }
    }
    if (mode === "viewer") {
      try {
        const origin = new URL(mobileAppUrl()).origin;
        setViewerUrl(`${origin}/walkthroughs/${encodeURIComponent(walkthrough.id)}`);
      } catch {
        Alert.alert("Plan viewer unavailable", "This build needs its Walkthu web address configured.");
        return;
      }
    }
    setCamera(cameraOwner.open(mode, scopeKey));
  }
  function closeCamera(lease: CaptureCameraLease | null) {
    if (cameraOwner.close(lease)) setCamera(null);
  }

  useEffect(() => {
    void bootstrap();
  }, [walkthrough.id]);

  useEffect(() => {
    if (!startedAt) return;
    const timer = setInterval(() => setElapsedMs(Date.now() - startedAt), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  useEffect(() => {
    setNodeTitle(selectedNode?.title ?? "");
  }, [selectedNode?.id, selectedNode?.title]);

  async function bootstrap() {
    await ensureWalkthroughFolders(walkthrough.id);
    await writeWalkthroughManifest(walkthrough.id, walkthrough);
    await reloadLocalContent();
  }

  async function reloadLocalContent() {
    setNodes(await listNodes(walkthrough.id, session.user.id));
    setNotes(await listNotes(walkthrough.id, session.user.id));
  }

  async function startRecording() {
    await runRecordingStartOnce(
      recordingStartInFlightRef,
      async () => {
        setRecordingNotice(null);
        const result = await startMasterAudioRecording({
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
          prepareRecorder: () => recorder.prepareToRecordAsync(),
          startRecorder: () => recorder.record(),
        });
        if (!result.ok) {
          Alert.alert(result.alert);
          return;
        }

        setRecordingNotice(result.notice);
        setStartedAt(Date.now());
        setElapsedMs(0);
      },
      setStartingRecording,
    );
  }

  async function stopRecording() {
    const recordingStartedAt = startedAt;
    const recorderDurationMs = recorder.getStatus().durationMillis;
    await recorder.stop();
    const uri = recorder.uri;
    const endedAtMs = Date.now();
    setStartedAt(null);
    setRecordingNotice(null);

    if (!uri || recordingStartedAt === null) {
      Alert.alert("The recorder did not produce a master audio file.");
      return;
    }

    const durationMs = Math.max(
      0,
      Math.round(
        recorderDurationMs > 0
          ? recorderDurationMs
          : endedAtMs - recordingStartedAt,
      ),
    );
    setElapsedMs(durationMs);

    let capture: Awaited<ReturnType<typeof persistMasterAudioCapture>>;
    try {
      capture = await persistMasterAudioCapture({
        ownerId: session.user.id,
        walkthroughId: walkthrough.id,
        sourceUri: uri,
        durationMs,
        startedAt: new Date(recordingStartedAt).toISOString(),
        endedAt: new Date(endedAtMs).toISOString(),
      });
    } catch (error) {
      const failure = masterAudioCaptureFailureCopy(error);
      setSyncMessage(failure.status);
      Alert.alert(failure.alert);
      return;
    }

    setLastRecordingId(capture.recordingId);
    setSyncMessage(
      audioSyncMessage(await getLocalAudioRecording(capture.recordingId)),
    );
    try {
      await syncOutbox(session.user.id);
    } catch {
      // Durable state below remains the source of truth for the status copy.
    }
    setSyncMessage(
      audioSyncMessage(await getLocalAudioRecording(capture.recordingId)),
    );
  }

  async function addNode() {
    if (!walkthrough.default_floor_id) {
      Alert.alert(
        "This walkthrough has no active floor. Add a floor on the web app, then refresh mobile before capturing nodes.",
      );
      return;
    }
    const index = nodes.length + 1;
    const id = await createNode({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      floorId: walkthrough.default_floor_id,
      title: `Node ${index}`,
      pageIndex: 0,
      xPct: 0.5,
      yPct: 0.5,
      recordingMs: elapsedMs,
    });
    setSelectedNodeId(id);
    await reloadLocalContent();
  }

  async function saveNote() {
    if (!noteText.trim()) return;

    if (selectedNoteId) {
      await updateNote({
        id: selectedNoteId,
        ownerId: session.user.id,
        walkthroughId: walkthrough.id,
        text: noteText.trim(),
      });
    } else {
      await createNote({
        ownerId: session.user.id,
        walkthroughId: walkthrough.id,
        nodeId: selectedNodeId,
        text: noteText.trim(),
      });
    }
    setSelectedNoteId(null);
    setNoteText("");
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

  async function handleCameraCapture(input: { uri: string; kind: "photo" | "video" }, lease: CaptureCameraLease | null) {
    if (!cameraOwner.owns(lease, scopeKey)) return;
    const filename = `${input.kind}-${Date.now()}.${input.kind === "photo" ? "jpg" : "mp4"}`;
    const copiedPath = await copyIntoWalkthroughMedia({
      walkthroughId: walkthrough.id,
      sourceUri: input.uri,
      kind: input.kind,
      filename,
    });
    // Once the scoped copy starts, finish its original media row even after Close/scope
    // retirement. Dropping this completion would strand the new copy. The captured
    // owner/walkthrough/node/time never switch to the later render or camera lease.
    const context = captureWindowForTimestamp({
      capturedAtMs: elapsedMs,
      recordingDurationMs: Math.max(elapsedMs, 1),
      beforeMs: 15_000,
      afterMs: 15_000,
    });

    await createMediaAsset({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      nodeId: selectedNodeId,
      kind: input.kind,
      localPath: copiedPath,
      capturedAtMs: elapsedMs,
    });

    if (!cameraOwner.owns(lease, scopeKey)) return;
    buildAudioRange({
      walkthroughId: walkthrough.id,
      recordingId: "master",
      mediaAssetId: filename,
      startMs: context.startMs,
      endMs: Math.max(context.endMs, context.startMs + 1),
    });

    closeCamera(lease);
  }

  async function runSync() {
    const result = await syncOutbox(session.user.id);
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

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{walkthrough.name}</Text>
          <Text style={styles.caption}>
            {formatElapsed(elapsedMs)} · {recording ? "recording" : "not recording"}
          </Text>
        </View>
        <Pressable onPress={onClose} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Close</Text>
        </Pressable>
      </View>

      <View style={styles.canvas}>
        <Text style={styles.canvasLabel}>Floor canvas</Text>
        {nodes.map((node) => (
          <Pressable
            key={node.id}
            onPress={() => setSelectedNodeId(node.id)}
            style={[
              styles.node,
              {
                left: `${node.x}%`,
                top: `${node.y}%`,
                borderColor: selectedNodeId === node.id ? "#b42318" : "#2563eb",
              },
            ]}
          />
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.controls}>
        <View style={styles.buttonRow}>
          <Pressable onPress={() => openCamera("viewer")} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Plan &amp; tracking</Text>
          </Pressable>
          <Pressable
            onPress={recording ? stopRecording : startRecording}
            disabled={startingRecording}
            style={[
              styles.primaryButton,
              recording && styles.dangerButton,
              startingRecording && styles.disabledButton,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {recording
                ? "Stop master audio"
                : startingRecording
                  ? "Starting…"
                  : "Start walkthrough"}
            </Text>
          </Pressable>
          <Pressable onPress={runSync} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Sync</Text>
          </Pressable>
        </View>

        {syncMessage ? <Text style={styles.syncMessage}>{syncMessage}</Text> : null}
        {recordingNotice ? (
          <Text style={styles.syncMessage}>{recordingNotice}</Text>
        ) : null}

        <View style={styles.buttonRow}>
          <Pressable onPress={addNode} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Place node</Text>
          </Pressable>
          <Pressable onPress={() => openCamera("media")} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Photo/video</Text>
          </Pressable>
          {indoorAvailable ? (
            <Pressable onPress={() => openCamera("indoor")} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Indoor sources</Text>
            </Pressable>
          ) : null}
        </View>

        {selectedNode ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Selected node</Text>
            <TextInput
              value={nodeTitle}
              onChangeText={setNodeTitle}
              placeholder="Node title"
              style={styles.singleLineInput}
            />
            <View style={styles.buttonRow}>
              <Pressable onPress={renameSelectedNode} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Rename node</Text>
              </Pressable>
              <Pressable
                onPress={confirmDeleteSelectedNode}
                style={[styles.secondaryButton, styles.destructiveOutlineButton]}
              >
                <Text style={styles.destructiveOutlineButtonText}>Delete node</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>
            {selectedNoteId
              ? "Edit note"
              : selectedNode
                ? `Notes for ${selectedNode.title}`
                : "Global notes"}
          </Text>
          <TextInput
            multiline
            value={noteText}
            onChangeText={setNoteText}
            placeholder="Type during capture without interrupting the walkthrough."
            style={styles.noteInput}
          />
          <View style={styles.buttonRow}>
            <Pressable onPress={saveNote} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>
                {selectedNoteId ? "Update note" : "Save note"}
              </Text>
            </Pressable>
            <Pressable onPress={copySelectedNote} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Copy</Text>
            </Pressable>
            <Pressable onPress={pasteNoteText} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Paste</Text>
            </Pressable>
            {selectedNoteId ? (
              <>
                <Pressable onPress={cancelNoteEditing} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Cancel edit</Text>
                </Pressable>
                <Pressable
                  onPress={confirmDeleteSelectedNote}
                  style={[styles.secondaryButton, styles.destructiveOutlineButton]}
                >
                  <Text style={styles.destructiveOutlineButtonText}>Delete note</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Recent notes</Text>
          {notes.map((note) => (
            <Pressable
              key={note.id}
              onPress={() => selectNoteForEditing(note)}
              style={[
                styles.noteRow,
                selectedNoteId === note.id && styles.selectedNoteRow,
              ]}
            >
              <Text style={styles.noteRowText}>
                {note.node_id ? "Linked" : "Global"} · {note.text}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {cameraMode === "media" ? (
        <Modal visible animationType="slide" onRequestClose={() => closeCamera(camera)}>
          <CameraCapture key={`${scopeKey}:${camera?.generation}`} onCapture={input => { void handleCameraCapture(input, camera); }} onClose={() => closeCamera(camera)} />
        </Modal>
      ) : cameraMode === "indoor" ? (
        <Modal visible animationType="slide" onRequestClose={() => closeCamera(camera)}>
          <IndoorCaptureSession key={`${scopeKey}:${camera?.generation}`} processor={indoorProcessor} onClose={() => closeCamera(camera)} />
        </Modal>
      ) : cameraMode === "viewer" && viewerUrl ? (
        <Modal visible animationType="slide" onRequestClose={() => closeCamera(camera)}>
          <View style={styles.screen}>
            <Pressable accessibilityRole="button" onPress={() => closeCamera(camera)} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Close plan</Text>
            </Pressable>
            <NativeViewerHost key={`${scopeKey}:${camera?.generation}`} viewerUrl={viewerUrl}
              ownerId={walkthrough.owner_id} walkthroughId={walkthrough.id} />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function formatElapsed(ms: number) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f7f8fa", paddingTop: 52 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 22, fontWeight: "700", color: "#14171f" },
  caption: { color: "#667085", marginTop: 2 },
  canvas: {
    marginHorizontal: 16,
    height: 320,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#b9c2d0",
    backgroundColor: "#eef2f7",
    overflow: "hidden",
  },
  canvasLabel: { position: "absolute", top: 12, left: 12, color: "#667085" },
  node: {
    position: "absolute",
    width: 18,
    height: 18,
    marginLeft: -9,
    marginTop: -9,
    borderRadius: 9,
    borderWidth: 2,
    backgroundColor: "#fff",
  },
  controls: { padding: 16, gap: 12 },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dangerButton: { backgroundColor: "#b42318" },
  disabledButton: { opacity: 0.55 },
  primaryButtonText: { color: "#fff", fontWeight: "700" },
  secondaryButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd3df",
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  secondaryButtonText: { color: "#344054", fontWeight: "700" },
  destructiveOutlineButton: { borderColor: "#fda29b" },
  destructiveOutlineButtonText: { color: "#b42318", fontWeight: "700" },
  syncMessage: {
    borderRadius: 6,
    backgroundColor: "#eff6ff",
    color: "#1d4ed8",
    padding: 10,
  },
  panel: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#d8dde8",
    backgroundColor: "#fff",
    padding: 12,
    gap: 10,
  },
  panelTitle: { fontWeight: "700", color: "#14171f" },
  noteInput: {
    borderWidth: 1,
    borderColor: "#cbd3df",
    borderRadius: 6,
    padding: 10,
    minHeight: 88,
    textAlignVertical: "top",
  },
  singleLineInput: {
    borderWidth: 1,
    borderColor: "#cbd3df",
    borderRadius: 6,
    padding: 10,
  },
  noteRow: {
    backgroundColor: "#f1f4f9",
    borderRadius: 6,
    padding: 10,
  },
  selectedNoteRow: { borderWidth: 1, borderColor: "#2563eb" },
  noteRowText: { color: "#344054" },
});
