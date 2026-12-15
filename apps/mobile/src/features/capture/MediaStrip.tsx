import { useEffect, useRef, useState } from "react";
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import { StatusBar } from "expo-status-bar";
import { ImageOff, Play, X } from "lucide-react-native";
import type { LocalMediaAsset } from "@/storage/localDatabase";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

const TILE = 76;

export function MediaStrip({ media }: { media: readonly LocalMediaAsset[] }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [viewing, setViewing] = useState<LocalMediaAsset | null>(null);
  const activePlayer = useRef<VideoPlayer | null>(null);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  function disposePlayer() {
    const player = activePlayer.current;
    if (!player) return;
    activePlayer.current = null;
    try {
      player.pause();
    } finally {
      player.release();
    }
  }

  useEffect(() => disposePlayer, []);

  function openViewer(item: LocalMediaAsset) {
    disposePlayer();
    if (item.kind === "video") {
      try { activePlayer.current = createVideoPlayer(item.local_path); }
      catch {
        Alert.alert("Couldn’t play video", "Sync this walkthrough, then try again.");
        return;
      }
    }
    setViewing(item);
  }

  function closeViewer() {
    try {
      disposePlayer();
    } finally {
      setViewing(null);
    }
  }

  const markMissing = (id: string) => setMissing((prev) => new Set(prev).add(id));

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {media.map((item, index) => {
          const key = item.id + ":" + item.local_path;
          const gone = missing.has(key);
          const label = `${item.kind === "photo" ? "Photo" : "Video"} ${media.length - index} of ${media.length}`;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={gone ? `${label}, retry loading photo` : label}
              onPress={() => {
                if (!gone) return openViewer(item);
                setMissing(previous => {
                  const next = new Set(previous);
                  next.delete(key);
                  return next;
                });
              }}
              style={styles.tile}
            >
              {({ pressed }) => (
                <>
              {item.kind === "photo" && !gone ? (
                <Image
                  source={{ uri: item.local_path }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                  onError={() => markMissing(key)}
                />
              ) : (
                <View style={styles.tileInner}>
                  {gone ? (
                    <ImageOff size={18} color={colors.inkMuted} strokeWidth={1.75} />
                  ) : (
                    <Play size={18} color={colors.ink} strokeWidth={1.75} />
                  )}
                  <Text style={styles.tileText}>{gone ? "Retry" : "Video"}</Text>
                </View>
              )}
                  {pressed ? <View style={styles.pressTint} /> : null}
                </>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      <Modal visible={Boolean(viewing)} animationType="fade" onRequestClose={closeViewer}>
        <View style={styles.viewer}>
          {/* The viewer is black in both modes, so the clock and battery stay white over it. */}
          {viewing ? <StatusBar style="light" /> : null}
          {viewing?.kind === "video" ? (
            activePlayer.current ? (
              <VideoView player={activePlayer.current} nativeControls contentFit="contain" style={styles.viewerImage} />
            ) : null
          ) : viewing ? (
            <Image
              source={{ uri: viewing.local_path }}
              style={styles.viewerImage}
              resizeMode="contain"
              accessibilityLabel="Photo"
              onError={() => {
                markMissing(viewing.id + ":" + viewing.local_path);
                closeViewer();
                Alert.alert("Couldn’t open photo", "Sync this walkthrough or tap Retry on the photo.");
              }}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close viewer"
            onPress={closeViewer}
            hitSlop={10}
            style={({ pressed }) => [styles.close, { top: insets.top + 8 }, pressed && styles.closePressed]}
          >
            <X size={22} color="#ffffff" strokeWidth={1.75} />
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { gap: 8 },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: colors.paperRaised,
  },
  // A fill under a photo would not show, so a press lays the shared dark tint over it.
  pressTint: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.pressTint },
  tileInner: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4 },
  tileText: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted },
  // The photo viewer is black in both modes, like the camera.
  viewer: { flex: 1, backgroundColor: "#000000", alignItems: "center", justifyContent: "center" },
  viewerImage: { width: "100%" as const, height: "100%" as const },
  close: {
    position: "absolute",
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff1f",
  },
  closePressed: { backgroundColor: "#ffffff40" },
}));
