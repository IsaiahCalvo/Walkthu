import { useEffect, useRef, useState } from "react";
import { Alert, Modal, Pressable, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { OrphanedRecordingBar } from "./OrphanedRecordingBar";
import { Button } from "@/components/ui";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

export function CameraCapture({
  onCapture,
  onClose,
}: {
  onCapture: (input: { uri: string; kind: "photo" | "video" }) => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [recording, setRecording] = useState(false);

  const activeTake = useRef<CameraView | null>(null);
  const closed = useRef(false);

  function discardTake() {
    closed.current = true;
    const recorder = activeTake.current;
    activeTake.current = null;
    recorder?.stopRecording();
  }

  useEffect(() => () => {
    if (activeTake.current) discardTake();
  }, []);

  function closeCamera() {
    try {
      discardTake();
    } finally {
      onClose();
    }
  }

  async function takePhoto() {
    const result = await camera.current?.takePictureAsync({ quality: 0.82 });
    if (!closed.current && result?.uri) {
      onCapture({ uri: result.uri, kind: "photo" });
    }
  }

  async function toggleVideo() {
    const recorder = camera.current;
    if (!recorder) return;
    if (activeTake.current) {
      activeTake.current.stopRecording();
      return;
    }

    activeTake.current = recorder;
    setRecording(true);
    try {
      const result = await recorder.recordAsync({ maxDuration: 120 });
      if (!closed.current && result?.uri) onCapture({ uri: result.uri, kind: "video" });
    } catch {
      if (!closed.current) Alert.alert("Couldn’t record video", "Try recording again.");
    } finally {
      activeTake.current = null;
      if (!closed.current) setRecording(false);
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={closeCamera}>
      <OrphanedRecordingBar />
      {!permission?.granted ? (
        <View style={styles.permission}>
          <Text style={styles.permissionText}>Walkthru needs the camera to add photos and videos to nodes.</Text>
          <Button label="Allow camera" kind="primary" onPress={() => void requestPermission()} />
          <Button label="Close" kind="quiet" onPress={closeCamera} />
        </View>
      ) : (
        <View style={styles.container}>
          <CameraView ref={camera} style={styles.camera} mode="video" mute />
          <View style={styles.controls}>
            <Pressable onPress={closeCamera} style={({ pressed }) => [styles.side, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.sideText}>Close</Text>
            </Pressable>
            <Pressable
              onPress={() => void takePhoto()}
              disabled={recording}
              accessibilityRole="button"
              accessibilityLabel="Take photo"
              style={({ pressed }) => [styles.shutter, pressed && styles.pressed, recording && styles.dim]}
            >
              <View style={styles.shutterInner} />
            </Pressable>
            <Pressable
              onPress={() => void toggleVideo()}
              accessibilityRole="button"
              accessibilityLabel={recording ? "Stop video" : "Record video without sound"}
              style={({ pressed }) => [styles.side, pressed && styles.pressed]}
            >
              <View style={[styles.videoDot, recording && styles.videoStop]} />
              <Text style={styles.sideText}>{recording ? "Stop" : "Video"}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </Modal>
  );
}

const useStyles = makeStyles((colors, type) => ({
  container: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  controls: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 18,
    paddingBottom: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#131315cc",
  },
  side: { width: 84, alignItems: "center", gap: 6, paddingVertical: 8, borderRadius: 2 },
  pressed: { backgroundColor: colors.pressTint },
  sideText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  shutter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
    borderColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.ink },
  dim: { opacity: 0.4 },
  videoDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.danger },
  videoStop: { borderRadius: 2 },
  permission: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
    backgroundColor: colors.paperDeep,
  },
  permissionText: { ...type.body, textAlign: "center", marginBottom: 6 },
}));
