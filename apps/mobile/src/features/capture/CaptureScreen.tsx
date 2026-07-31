import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  GestureResponderEvent,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import type { Session } from "@supabase/supabase-js";
import { buildAudioRange, captureWindowForTimestamp } from "@walkthrough/shared";
import type { LocalWalkthrough, LocalNode, LocalNote } from "@/storage/localDatabase";
import {
  createMediaAsset,
  createNode,
  createNote,
  listNodes,
  listNotes,
  updateNodePosition,
} from "@/storage/localDatabase";
import {
  copyIntoWalkthroughMedia,
  ensureWalkthroughFolders,
  writeWalkthroughManifest,
} from "@/storage/walkthroughFiles";
import { syncOutbox } from "@/sync/syncQueue";
import { CameraCapture } from "./CameraCapture";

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
  const [noteText, setNoteText] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<"select" | "node">("select");
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  const recording = startedAt !== null;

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

  async function bootstrap() {
    await ensureWalkthroughFolders(walkthrough.id);
    await writeWalkthroughManifest(walkthrough.id, walkthrough);
    await reloadLocalContent();
  }

  async function reloadLocalContent() {
    setNodes(await listNodes(walkthrough.id));
    setNotes(await listNotes(walkthrough.id));
  }

  async function startRecording() {
    const permission = await AudioModule.requestRecordingPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Microphone permission is required for master audio.");
      return;
    }

    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      allowsBackgroundRecording: true,
    });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setStartedAt(Date.now());
    setElapsedMs(0);
  }

  async function stopRecording() {
    await recorder.stop();
    const uri = recorder.uri;
    setStartedAt(null);

    if (uri) {
      const { absolute } = await ensureWalkthroughFolders(walkthrough.id);
      await FileSystem.copyAsync({ from: uri, to: absolute.masterAudio });
    }
  }

  async function addNode(input?: { x: number; y: number }) {
    const index = nodes.length + 1;
    const x = input?.x ?? 50;
    const y = input?.y ?? 50;
    const id = await createNode({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      title: `Node ${index}`,
      x,
      y,
      recordingMs: elapsedMs,
    });
    setSelectedNodeId(id);
    await reloadLocalContent();
  }

  async function placeNodeFromCanvas(event: GestureResponderEvent) {
    if (activeTool !== "node" || !canvasSize.width || !canvasSize.height) return;

    const x = clampPercent((event.nativeEvent.locationX / canvasSize.width) * 100);
    const y = clampPercent((event.nativeEvent.locationY / canvasSize.height) * 100);
    await addNode({ x, y });
    setActiveTool("select");
  }

  function updateNodePreview(id: string, x: number, y: number) {
    setNodes((current) =>
      current.map((node) =>
        node.id === id ? { ...node, x: clampPercent(x), y: clampPercent(y) } : node,
      ),
    );
  }

  async function moveNode(node: LocalNode, x: number, y: number) {
    const nextX = clampPercent(x);
    const nextY = clampPercent(y);
    updateNodePreview(node.id, nextX, nextY);
    await updateNodePosition({
      id: node.id,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      floorId: node.floor_id,
      title: node.title,
      x: nextX,
      y: nextY,
    });
    await reloadLocalContent();
  }

  function handleCanvasLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    setCanvasSize({ width, height });
  }

  async function saveNote() {
    if (!noteText.trim()) return;

    await createNote({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      nodeId: selectedNodeId,
      text: noteText.trim(),
    });
    setNoteText("");
    await reloadLocalContent();
  }

  async function copySelectedNote() {
    const selectedNote = notes.find((note) => note.node_id === selectedNodeId) ?? notes[0];
    if (selectedNote) {
      await Clipboard.setStringAsync(selectedNote.text);
    }
  }

  async function pasteNoteText() {
    setNoteText(await Clipboard.getStringAsync());
  }

  async function handleCameraCapture(input: { uri: string; kind: "photo" | "video" }) {
    const filename = `${input.kind}-${Date.now()}.${input.kind === "photo" ? "jpg" : "mp4"}`;
    const copiedPath = await copyIntoWalkthroughMedia({
      walkthroughId: walkthrough.id,
      sourceUri: input.uri,
      kind: input.kind,
      filename,
    });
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

    buildAudioRange({
      walkthroughId: walkthrough.id,
      recordingId: "master",
      mediaAssetId: filename,
      startMs: context.startMs,
      endMs: Math.max(context.endMs, context.startMs + 1),
    });

    setCameraOpen(false);
  }

  async function runSync() {
    const result = await syncOutbox();
    setSyncMessage(result.skipped ? "Offline. Changes remain queued." : `Synced ${result.synced} change(s).`);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{walkthrough.name}</Text>
          <Text style={styles.caption}>
            {formatElapsed(elapsedMs)} - {recording ? "recording" : "not recording"}
          </Text>
        </View>
        <Pressable onPress={onClose} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Close</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={placeNodeFromCanvas}
        onLayout={handleCanvasLayout}
        style={[
          styles.canvas,
          activeTool === "node" ? styles.canvasPlacementMode : null,
        ]}
      >
        <Text style={styles.canvasLabel}>
          {activeTool === "node" ? "Tap the floor plan to place a node" : "Floor canvas"}
        </Text>
        {nodes.map((node) => (
          <DraggableNode
            key={node.id}
            node={node}
            canvasSize={canvasSize}
            selected={selectedNodeId === node.id}
            onSelect={() => setSelectedNodeId(node.id)}
            onPreview={updateNodePreview}
            onMove={moveNode}
          />
        ))}
      </Pressable>

      <ScrollView contentContainerStyle={styles.controls}>
        <View style={styles.buttonRow}>
          <Pressable
            onPress={recording ? stopRecording : startRecording}
            style={[styles.primaryButton, recording && styles.dangerButton]}
          >
            <Text style={styles.primaryButtonText}>
              {recording ? "Stop master audio" : "Start walkthrough"}
            </Text>
          </Pressable>
          <Pressable onPress={runSync} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Sync</Text>
          </Pressable>
        </View>

        {syncMessage ? <Text style={styles.syncMessage}>{syncMessage}</Text> : null}

        <View style={styles.buttonRow}>
          <Pressable
            onPress={() => setActiveTool(activeTool === "node" ? "select" : "node")}
            style={[
              styles.secondaryButton,
              activeTool === "node" ? styles.activeToolButton : null,
            ]}
          >
            <Text
              style={[
                styles.secondaryButtonText,
                activeTool === "node" ? styles.activeToolButtonText : null,
              ]}
            >
              Place node
            </Text>
          </Pressable>
          <Pressable onPress={() => setCameraOpen(true)} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Photo/video</Text>
          </Pressable>
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>
            {selectedNode ? `Notes for ${selectedNode.title}` : "Global notes"}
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
              <Text style={styles.primaryButtonText}>Save note</Text>
            </Pressable>
            <Pressable onPress={copySelectedNote} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Copy</Text>
            </Pressable>
            <Pressable onPress={pasteNoteText} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Paste</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Recent notes</Text>
          {notes.map((note) => (
            <Text key={note.id} style={styles.noteRow}>
              {note.node_id ? "Linked" : "Global"} - {note.text}
            </Text>
          ))}
        </View>
      </ScrollView>

      <Modal visible={cameraOpen} animationType="slide">
        <CameraCapture
          onCapture={handleCameraCapture}
          onClose={() => setCameraOpen(false)}
        />
      </Modal>
    </View>
  );
}

function formatElapsed(ms: number) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function clampPercent(value: number) {
  return Math.max(0, Math.min(100, Number(value.toFixed(2))));
}

function DraggableNode({
  node,
  canvasSize,
  selected,
  onSelect,
  onPreview,
  onMove,
}: {
  node: LocalNode;
  canvasSize: { width: number; height: number };
  selected: boolean;
  onSelect: () => void;
  onPreview: (id: string, x: number, y: number) => void;
  onMove: (node: LocalNode, x: number, y: number) => Promise<void>;
}) {
  const startRef = useRef({ x: node.x, y: node.y });
  const movedRef = useRef(false);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > 2 || Math.abs(gesture.dy) > 2,
        onPanResponderGrant: () => {
          movedRef.current = false;
          startRef.current = { x: node.x, y: node.y };
          onSelect();
        },
        onPanResponderMove: (_event, gesture) => {
          if (!canvasSize.width || !canvasSize.height) return;
          movedRef.current = true;
          const x = startRef.current.x + (gesture.dx / canvasSize.width) * 100;
          const y = startRef.current.y + (gesture.dy / canvasSize.height) * 100;
          onPreview(node.id, x, y);
        },
        onPanResponderRelease: (_event, gesture) => {
          if (!movedRef.current || !canvasSize.width || !canvasSize.height) {
            onSelect();
            return;
          }

          const x = startRef.current.x + (gesture.dx / canvasSize.width) * 100;
          const y = startRef.current.y + (gesture.dy / canvasSize.height) * 100;
          void onMove(node, x, y);
        },
      }),
    [canvasSize.height, canvasSize.width, node, onMove, onPreview, onSelect],
  );

  return (
    <View
      {...panResponder.panHandlers}
      style={[
        styles.nodeHitArea,
        {
          left: `${node.x}%`,
          top: `${node.y}%`,
        },
      ]}
    >
      <View
        style={[
          styles.node,
          {
            borderColor: selected ? "#b42318" : "#2563eb",
            backgroundColor: selected ? "#2563eb" : "#fff",
          },
        ]}
      />
      <Text style={styles.nodeLabel} numberOfLines={1}>
        {node.title}
      </Text>
    </View>
  );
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
  canvasPlacementMode: {
    borderColor: "#2563eb",
    backgroundColor: "#eaf1ff",
  },
  canvasLabel: { position: "absolute", top: 12, left: 12, color: "#667085" },
  nodeHitArea: {
    position: "absolute",
    width: 72,
    minHeight: 44,
    marginLeft: -36,
    marginTop: -15,
    alignItems: "center",
  },
  node: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    backgroundColor: "#fff",
  },
  nodeLabel: {
    marginTop: 3,
    maxWidth: 68,
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.86)",
    paddingHorizontal: 4,
    paddingVertical: 1,
    color: "#14171f",
    fontSize: 11,
    fontWeight: "700",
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
  activeToolButton: { backgroundColor: "#2563eb", borderColor: "#2563eb" },
  activeToolButtonText: { color: "#fff" },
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
  noteRow: {
    backgroundColor: "#f1f4f9",
    borderRadius: 6,
    padding: 10,
    color: "#344054",
  },
});
