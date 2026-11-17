import { useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ImageOff, Play, X } from "lucide-react-native";
import type { LocalMediaAsset } from "@/storage/localDatabase";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

const TILE = 76;

/**
 * The photos and videos taken on this phone for one Node, newest first. A tap
 * on a photo opens it full screen. The phone has no video player, so a video
 * shows as a tile only.
 */
export function MediaStrip({ media }: { media: readonly LocalMediaAsset[] }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [viewing, setViewing] = useState<LocalMediaAsset | null>(null);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  const markMissing = (id: string) => setMissing((prev) => new Set(prev).add(id));

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {media.map((item, index) => {
          const gone = missing.has(item.id);
          const label = `${item.kind === "photo" ? "Photo" : "Video"} ${media.length - index} of ${media.length}`;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={gone ? `${label}, not on this phone` : label}
              disabled={item.kind !== "photo" || gone}
              onPress={() => setViewing(item)}
              style={styles.tile}
            >
              {({ pressed }) => (
                <>
              {item.kind === "photo" && !gone ? (
                <Image
                  source={{ uri: item.local_path }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                  onError={() => markMissing(item.id)}
                />
              ) : (
                <View style={styles.tileInner}>
                  {gone ? (
                    <ImageOff size={18} color={colors.inkMuted} strokeWidth={1.75} />
                  ) : (
                    <Play size={18} color={colors.ink} strokeWidth={1.75} />
                  )}
                  <Text style={styles.tileText}>{gone ? "Not here" : "Video"}</Text>
                </View>
              )}
                  {pressed ? <View style={styles.pressTint} /> : null}
                </>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      <Modal visible={Boolean(viewing)} animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={styles.viewer}>
          {/* The viewer is black in both modes, so the clock and battery stay white over it. */}
          {viewing ? <StatusBar style="light" /> : null}
          {viewing ? (
            <Image
              source={{ uri: viewing.local_path }}
              style={styles.viewerImage}
              resizeMode="contain"
              accessibilityLabel="Photo"
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            onPress={() => setViewing(null)}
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
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: colors.paperRaised,
  },
  // A fill under a photo would not show, so a press lays the shared dark tint over it.
  pressTint: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.pressTint },
  tileInner: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4 },
  tileText: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted },
  // The photo viewer is black in both modes, like the camera.
  viewer: { flex: 1, backgroundColor: "#000000", alignItems: "center", justifyContent: "center" },
  viewerImage: { width: "100%", height: "100%" },
  close: {
    position: "absolute",
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff1f",
  },
  closePressed: { backgroundColor: "#ffffff40" },
}));
