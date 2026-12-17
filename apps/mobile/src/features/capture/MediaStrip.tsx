import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { toast } from "@/components/toastStore";
import { ModalHosts, modalBack } from "@/components/ModalHosts";
import { SurveyIcon } from "@/components/SurveyIcon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import { StatusBar } from "expo-status-bar";
import { ImageOff, Play, X } from "lucide-react-native";
import type { LocalMediaAsset } from "@/storage/localDatabase";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

const TILE = 76;

type RemoteVideo = Pick<LocalMediaAsset, "id" | "node_id" | "captured_at_ms"> & { kind: "video"; local_path: null };
export type ViewerMedia = LocalMediaAsset | RemoteVideo;

export function MediaStrip({ media: source, remoteVideo }: {
  media: readonly ViewerMedia[]; remoteVideo?: (item: RemoteVideo) => ReactNode;
}) {
  const media = useMemo(() => [...source].sort((a, b) => a.captured_at_ms - b.captured_at_ms || a.id.localeCompare(b.id)), [source]);
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const followLatest = useRef(true);
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [viewing, setViewing] = useState<ViewerMedia | null>(null);
  const index = viewing ? media.findIndex(item => item.id === viewing.id && item.local_path === viewing.local_path && item.node_id === viewing.node_id) : -1;
  const activePlayer = useRef<VideoPlayer | null>(null);
  const listener = useRef<{ remove: () => void } | null>(null);
  const [failedVideo, setFailedVideo] = useState(false);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  function disposePlayer() {
    const player = activePlayer.current;
    if (!player) return;
    activePlayer.current = null;
    listener.current?.remove();
    listener.current = null;
    try {
      player.pause();
    } finally {
      player.release();
    }
  }

  useEffect(() => disposePlayer, []);

  useEffect(() => {
    if (viewing && index < 0) closeViewer();
  }, [index, viewing]);

  function openViewer(item: ViewerMedia) {
    disposePlayer();
    setFailedVideo(false);
    if (item.kind === "video" && item.local_path !== null) {
      try {
        const player = createVideoPlayer(item.local_path);
        activePlayer.current = player;
        listener.current = player.addListener?.("statusChange", event => {
          if (event.status === "error" && activePlayer.current === player) setFailedVideo(true);
        }) ?? null;
        if (player.status === "error") setFailedVideo(true);
      } catch {
        disposePlayer();
        setViewing(null);
        toast.error("Couldn’t play video. Sync this walkthrough, then try again.");
        return;
      }
    }
    setViewing(item);
  }

  /** One step through the items, wrapping at either end. */
  function step(direction: 1 | -1) {
    if (index < 0 || media.length < 2) return;
    openViewer(media[(index + direction + media.length) % media.length]!);
  }
  // A video brings its own controls (the scrubber is a sideways drag), so the
  // swipe between items and the swipe down to close stand down while one is
  // shown; the chevrons and Close still move and close (review 2, item 9).
  const video = viewing?.kind === "video" || viewing?.local_path === null;
  const latest = useRef({ step, close: () => closeViewer(), video });
  latest.current = { step, close: () => closeViewer(), video };
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, g) => viewerSwipeTakes(g, latest.current.video),
    onPanResponderRelease: (_event, g) => {
      if (Math.abs(g.dx) > Math.abs(g.dy)) {
        if (g.dx < -60 || g.vx < -0.65) latest.current.step(1);
        else if (g.dx > 60 || g.vx > 0.65) latest.current.step(-1);
      } else if (g.dy > 82 || g.vy > 0.65) latest.current.close();
    },
  }), []);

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
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}
        onScrollBeginDrag={() => { followLatest.current = false; }}
        onContentSizeChange={() => { if (followLatest.current) strip.current?.scrollToEnd({ animated: false }); }}>
        {media.map((item, index) => {
          const key = item.id + ":" + item.local_path;
          const gone = missing.has(key);
          const label = `${item.kind === "photo" ? "Photo" : item.local_path === null ? "Web video" : "Video"} ${index + 1} of ${media.length}`;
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
                  <Text style={styles.tileText}>{gone ? "Retry" : item.local_path === null ? "Web video" : "Video"}</Text>
                </View>
              )}
                  {pressed ? <View style={styles.pressTint} /> : null}
                </>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      <Modal visible={index >= 0} animationType="fade" onRequestClose={modalBack(closeViewer)}>
        <View style={styles.viewer} {...swipe.panHandlers}>
          {/* The viewer is black in both modes, so the clock and battery stay white over it. */}
          {viewing ? <StatusBar style="light" /> : null}
          {index < 0 ? null : viewing?.local_path === null ? remoteVideo?.(viewing) : viewing?.kind === "video" ? (
            failedVideo ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Retry video" onPress={() => openViewer(viewing)}
                style={[styles.pager, { padding: 16 }]}>
                <Text style={styles.position}>Couldn’t play video · Retry</Text>
              </Pressable>
            ) : activePlayer.current ? (
              <VideoView key={viewing.id} player={activePlayer.current} nativeControls contentFit="contain" style={styles.viewerImage} />
            ) : null
          ) : viewing ? (
            <Image
              key={viewing.id}
              source={{ uri: viewing.local_path }}
              style={styles.viewerImage}
              resizeMode="contain"
              accessibilityLabel="Photo"
              onError={() => {
                markMissing(viewing.id + ":" + viewing.local_path);
                closeViewer();
                toast.error("Couldn’t open photo. Sync this walkthrough or tap Retry on the photo.");
              }}
            />
          ) : null}
          {/* Survey's viewer: a top bar with the kind and "n of N", chevrons that
              wrap from the last item to the first, and a swipe between items
              (down closes). Deleting media needs a local delete in storage first. */}
          {index >= 0 ? (
            <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="none">
              <Text style={styles.title}>{viewing?.kind === "video" ? "Video" : "Photo"}</Text>
              {media.length > 1 ? <Text style={styles.position} accessibilityLiveRegion="polite">{index + 1} of {media.length}</Text> : null}
            </View>
          ) : null}
          {index >= 0 && media.length > 1 ? (["Previous media", "Next media"] as const).map(label => (
            <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
              onPress={() => step(label === "Next media" ? 1 : -1)}
              style={({ pressed }) => [styles.side, label === "Next media" ? { right: 8 } : { left: 8 }, pressed && styles.closePressed]}>
              <SurveyIcon name={label === "Next media" ? "next" : "previous"} size={22} color="#ffffff" />
            </Pressable>
          )) : null}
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
        <ModalHosts toastTop={48} />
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
  pager: { position: "absolute", flexDirection: "row", alignItems: "center", borderRadius: 22, backgroundColor: "#141414d9" },
  topBar: { position: "absolute", left: 16, right: 72, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  title: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 15 },
  side: { position: "absolute", top: "50%" as const, marginTop: -22, width: 44, height: 44, borderRadius: 22,
    alignItems: "center", justifyContent: "center", backgroundColor: "#141414d9" },
  position: { color: "#ffffff", fontFamily: fonts.medium, fontSize: 13, fontVariant: ["tabular-nums"] },
  step: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  arrow: { color: "#ffffff", fontSize: 28, lineHeight: 32 },
  dim: { opacity: 0.4 },
  close: {
    position: "absolute",
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#141414d9",
  },
  closePressed: { backgroundColor: "#ffffff40" },
}));

/** Whether a drag in the media viewer is a swipe between items or down to close. Never over a video. */
export function viewerSwipeTakes(g: { dx: number; dy: number }, video: boolean) {
  if (video) return false;
  return Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5
    || g.dy > 20 && g.dy > Math.abs(g.dx) * 1.5;
}
