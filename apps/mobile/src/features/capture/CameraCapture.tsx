import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";

export function CameraCapture({
  onCapture,
  onClose,
}: {
  onCapture: (input: { uri: string; kind: "photo" | "video" }) => void;
  onClose: () => void;
}) {
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [recording, setRecording] = useState(false);

  if (!permission?.granted) {
    return (
      <View style={styles.permission}>
        <Text style={styles.permissionText}>Camera access is needed for capture.</Text>
        <Pressable onPress={requestPermission} style={styles.button}>
          <Text style={styles.buttonText}>Allow camera</Text>
        </Pressable>
        <Pressable onPress={onClose} style={styles.secondaryButton}>
          <Text>Close</Text>
        </Pressable>
      </View>
    );
  }

  async function takePhoto() {
    const result = await camera.current?.takePictureAsync({ quality: 0.82 });
    if (result?.uri) {
      onCapture({ uri: result.uri, kind: "photo" });
    }
  }

  async function toggleVideo() {
    if (recording) {
      camera.current?.stopRecording();
      setRecording(false);
      return;
    }

    setRecording(true);
    const result = await camera.current?.recordAsync({ maxDuration: 120 });
    setRecording(false);
    if (result?.uri) {
      onCapture({ uri: result.uri, kind: "video" });
    }
  }

  return (
    <View style={styles.container}>
      <CameraView ref={camera} style={styles.camera} mode="video" mute />
      <View style={styles.controls}>
        <Pressable onPress={takePhoto} style={styles.button}>
          <Text style={styles.buttonText}>Photo</Text>
        </Pressable>
        <Pressable
          onPress={toggleVideo}
          style={[styles.button, recording && styles.recording]}
        >
          <Text style={styles.buttonText}>{recording ? "Stop" : "Muted video"}</Text>
        </Pressable>
        <Pressable onPress={onClose} style={styles.secondaryButton}>
          <Text>Close</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  controls: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 28,
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },
  button: {
    backgroundColor: "#2563eb",
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  recording: { backgroundColor: "#b42318" },
  buttonText: { color: "#fff", fontWeight: "700" },
  secondaryButton: {
    backgroundColor: "#fff",
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  permission: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    gap: 12,
    backgroundColor: "#f7f8fa",
  },
  permissionText: { color: "#344054", textAlign: "center" },
});
