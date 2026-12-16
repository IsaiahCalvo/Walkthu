import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Modal, Pressable, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { OrphanedRecordingBar } from "./OrphanedRecordingBar";
import { Button } from "@/components/ui";
import { toast } from "@/components/toastStore";
import { ModalHosts, modalBack } from "@/components/ModalHosts";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

export function CameraCapture({
  onCapture,
  onClose,
}: {
  onCapture: (input: { uri: string; kind: "photo" | "video" }) => void | Promise<void>;
  onClose: () => void;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const blocked = !permission?.granted && permission?.canAskAgain === false;
  useEffect(() => {
    if (!blocked) return;
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void getPermission().catch(() => {});
    });
    return () => subscription.remove();
  }, [blocked, getPermission]);

  async function allowCamera() {
    try {
      if (blocked) await Linking.openSettings();
      else await requestPermission();
    } catch {
      toast.error("Enable camera access for Walkthru in your device settings.");
    }
  }
  const [recording, setRecording] = useState(false);

  const taking = useRef(false);
  const [busy, setBusy] = useState(false);
  const activeTake = useRef<CameraView | null>(null);
  const closed = useRef(false);

  function discardTake() {
    closed.current = true;
    const recorder = activeTake.current;
    activeTake.current = null;
    try { recorder?.stopRecording(); }
    catch { /* A suspended device may have released the camera already. */ }
  }

  useEffect(() => {
    closed.current = false;
    return discardTake;
  }, []);

  function closeCamera() {
    try {
      discardTake();
    } finally {
      onClose();
    }
  }

  async function takePhoto() {
    if (closed.current || taking.current || activeTake.current) return;
    taking.current = true;
    setBusy(true);
    try {
      const result = await camera.current?.takePictureAsync({ quality: 0.82 });
      if (closed.current) return;
      if (!result?.uri) throw new Error("No photo returned");
      await onCapture({ uri: result.uri, kind: "photo" });
    } catch {
      if (!closed.current) toast.error("Couldn’t take photo. Try taking the photo again.");
    } finally {
      taking.current = false;
      if (!closed.current) setBusy(false);
    }
  }

  async function toggleVideo() {
    const recorder = camera.current;
    if (!recorder || closed.current || taking.current) return;
    if (activeTake.current) {
      try { activeTake.current.stopRecording(); }
      catch { toast.error("Couldn’t stop video. Try tapping Stop again."); }
      return;
    }

    activeTake.current = recorder;
    setRecording(true);
    try {
      const result = await recorder.recordAsync({ maxDuration: 120 });
      if (closed.current) return;
      if (!result?.uri) throw new Error("No video returned");
      activeTake.current = null;
      taking.current = true;
      setRecording(false);
      setBusy(true);
      await onCapture({ uri: result.uri, kind: "video" });
    } catch {
      if (!closed.current) toast.error("Couldn’t record video. Try recording again.");
    } finally {
      activeTake.current = null;
      taking.current = false;
      if (!closed.current) { setRecording(false); setBusy(false); }
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={modalBack(closeCamera)}>
      <OrphanedRecordingBar />
      {!permission?.granted ? (
        <View style={styles.permission}>
          <Text style={styles.permissionText}>Walkthru needs the camera to add photos and videos to nodes.</Text>
          <Button label={blocked ? "Open settings" : "Allow camera"} kind="primary" onPress={() => void allowCamera()} />
          <Button label="Close" kind="quiet" onPress={closeCamera} />
        </View>
      ) : (
        <View style={styles.container}>
          <CameraView ref={camera} style={styles.camera} mode="video" mute />
          {/* A close × at the top left, clear of the notch. */}
          <Pressable onPress={closeCamera} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}
            style={({ pressed }) => [styles.close, { top: (insets.top ?? 0) + 8, left: 12 }, pressed && styles.pressed]}>
            <X size={22} color="#ffffff" strokeWidth={1.75} />
          </Pressable>
          {recording ? <VideoClock /> : null}
          <View style={[styles.controls, { paddingBottom: (insets.bottom ?? 0) + 16 }]}>
            <View style={styles.side} />
            <Pressable
              onPress={() => void takePhoto()}
              disabled={recording || busy}
              accessibilityRole="button"
              accessibilityLabel="Take photo"
              style={({ pressed }) => [styles.shutter, pressed && styles.pressed, (recording || busy) && styles.dim]}
            >
              <View style={styles.shutterInner} />
            </Pressable>
            <Pressable
              disabled={busy}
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
      {/* Toasts and dialogs from the camera or the save show over it, under the close ×. */}
      <ModalHosts toastTop={52} />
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
  close: { position: "absolute", width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#141414d9" },
  clock: { position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: "#141414d9" },
  clockDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  clockText: { fontFamily: fonts.semibold, fontSize: 13, color: "#ffffff", fontVariant: ["tabular-nums"] },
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

/** The video's elapsed time with a red dot; the last 10s of the 120s cap count down. */
function VideoClock() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.floor((now - start) / 1000);
  const left = 120 - seconds;
  return <View style={[styles.clock, { top: (insets.top ?? 0) + 14 }]} accessibilityLiveRegion="polite">
    <View style={styles.clockDot} />
    <Text style={styles.clockText}>{left <= 10 ? `${Math.max(0, left)}s left` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</Text>
  </View>;
}
