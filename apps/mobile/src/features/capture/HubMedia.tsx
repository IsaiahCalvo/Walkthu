import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useTheme } from "@/appearance";
import { Button } from "@/components/ui";
import { createMobileSupabaseReplayClient, supabase } from "@/lib/supabase";
import type { LocalMediaAsset } from "@/storage/localDatabase";
import { MediaStrip, type ViewerMedia } from "./MediaStrip";

type Scope = { owner: string; walk: string };
type Props = Scope & { media: LocalMediaAsset[] };
type Clip = { id: string; created_at: string; captured_at_ms: number; node_id: string | null };

async function videos({ owner, walk }: Scope) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || session.user.id !== owner) throw Error();
  const db = createMobileSupabaseReplayClient(session.access_token);
  const rows = <T extends string,>(columns: T) => db.from("media_assets").select(columns)
    .eq("walkthrough_id", walk).eq("kind", "video").is("deleted_at", null);
  return { db, rows };
}

// Keep video bytes off the device until someone opens a clip. Recheck
// visibility at that point in case a video was removed while the list was open.
async function openClip(scope: Scope, id: string, nodeId: string | null) {
  const { db, rows } = await videos(scope);
  const { data, error } = await rows("storage_path,node_id").eq("id", id).single();
  if (error || !data?.storage_path || (data.node_id ?? null) !== nodeId) throw Error();
  const signed = await db.storage.from("walkthrough-assets").createSignedUrl(data.storage_path, 3600);
  if (signed.error || !signed.data?.signedUrl) throw Error();
  return signed.data.signedUrl;
}

function Stream({ url, retry }: { url: string; retry: () => void }) {
  const player = useVideoPlayer(url);
  const [status, setStatus] = useState(player.status);
  useEffect(() => {
    const subscription = player.addListener("statusChange", event => setStatus(event.status));
    setStatus(player.status);
    return () => subscription.remove();
  }, [player]);
  useEffect(() => {
    if (status !== "loading" && status !== "idle") return;
    const timer = setTimeout(() => setStatus("error"), 30000);
    return () => clearTimeout(timer);
  }, [status]);
  if (status === "error") return <Button kind="primary" label="Couldn’t play video · Retry" onPress={retry} />;
  if (status !== "readyToPlay") return <Text style={{ color: "#ffffff" }}>Loading video…</Text>;
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: "100%", height: "100%" }} />;
}

function OpenVideo({ owner, walk, id, nodeId }: Scope & { id: string; nodeId: string | null }) {
  const [source, setSource] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setSource(undefined); setAttempt(value => value + 1); };
  useEffect(() => {
    let active = true;
    const timeout = setTimeout(() => { active = false; setSource(""); }, 30000);
    void openClip({ owner, walk }, id, nodeId).then(url => {
      if (active) setSource(url);
    }).catch(() => { if (active) setSource(""); }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); };
  }, [owner, walk, id, nodeId, attempt]);
  if (source === undefined) return <Text style={{ color: "#ffffff" }}>Opening video…</Text>;
  if (!source) return <Button kind="primary" label="Couldn’t open video · Retry" onPress={retry} />;
  return <Stream url={source} retry={retry} />;
}

function MediaList({ owner, walk, media }: Props) {
  const { colors } = useTheme();
  const [scope, setScope] = useState<"Walkthrough" | "Nodes">("Walkthrough");
  const [clips, setClips] = useState<Clip[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const { rows } = await videos({ owner, walk });
      const items: Clip[] = [];
      const size = 250;
      while (active) {
        const { data, error } = await rows("id,created_at,node_id,captured_at_ms")
          .order("captured_at_ms", { ascending: true }).order("id")
          .range(items.length, items.length + size - 1);
        if (error || !data) throw Error();
        items.push(...data);
        if (data.length < size) break;
      }
      if (active) setClips(items);
    }
    const timeout = setTimeout(() => { active = false; setFailed(true); }, 30000);
    void load().catch(() => { if (active) setFailed(true); }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); };
  }, [owner, walk, attempt]);

  const belongs = (item: { node_id: string | null }) => Boolean(item.node_id) === (scope === "Nodes");
  const allLocal = media.filter(item => item.walkthrough_id === walk && !item.deleted_at);
  const local = allLocal.filter(belongs);
  // Web numbers the oldest item first and opens at the most recent capture.
  // A local copy (including a pending deletion) takes precedence over the server.
  const localIds = new Set(media.filter(item => item.walkthrough_id === walk).map(item => item.id));
  const items: ViewerMedia[] = [...local];
  for (const clip of clips ?? []) {
    if (localIds.has(clip.id) || !belongs(clip)) continue;
    localIds.add(clip.id);
    items.push({ id: clip.id, kind: "video", local_path: null, node_id: clip.node_id ?? null,
      captured_at_ms: clip.captured_at_ms ?? (Date.parse(clip.created_at) || 0) });
  }
  const pending = local.filter(item => !item.synced).length;
  return <>
    <View style={{ flexDirection: "row", gap: 6 }}>
      {(["Walkthrough", "Nodes"] as const).map(option => <Button key={option} label={option}
        style={{ flex: 1 }} kind={scope === option ? "primary" : "secondary"}
        onPress={() => { setScope(option); }} />)}
    </View>
    {pending > 0 && <Text style={{ color: colors.inkMuted }}>{pending} waiting to sync</Text>}
    {items.length > 0 && <MediaStrip key={scope} media={items}
      remoteVideo={clip => <OpenVideo key={clip.id} owner={owner} walk={walk} id={clip.id} nodeId={clip.node_id} />} />}
    {failed ? <Button label="Couldn’t load web videos · Retry" onPress={() => {
      setFailed(false);
      setAttempt(value => value + 1);
    }} /> : !clips ? <Text style={{ color: colors.inkMuted }}>Checking for videos…</Text> :
      !items.length && <Text style={{ color: colors.inkMuted }}>{scope === "Nodes" ? "No node media yet. Open a node to add a photo or video." : "No walkthrough photos or videos yet."}</Text>}
  </>;
}

export function HubMedia(props: Props) {
  return <MediaList key={JSON.stringify([props.owner, props.walk])} {...props} />;
}
