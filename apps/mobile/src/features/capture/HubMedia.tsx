import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useTheme } from "@/appearance";
import { Button, SectionLabel } from "@/components/ui";
import { createMobileSupabaseReplayClient, supabase } from "@/lib/supabase";
import type { LocalMediaAsset } from "@/storage/localDatabase";
import { MediaStrip } from "./MediaStrip";

type Scope = { owner: string; walk: string };
type Props = Scope & { media: LocalMediaAsset[] };
type Clip = { id: string; created_at: string };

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
async function openClip(scope: Scope, id: string) {
  const { db, rows } = await videos(scope);
  const { data, error } = await rows("storage_path").eq("id", id).single();
  if (error || !data?.storage_path) throw Error();
  const signed = await db.storage.from("walkthrough-assets").createSignedUrl(data.storage_path, 3600);
  if (signed.error || !signed.data?.signedUrl) throw Error();
  return signed.data.signedUrl;
}

function Stream({ url, retry }: { url: string; retry: () => void }) {
  const player = useVideoPlayer(url);
  const [failed, setFailed] = useState(player.status === "error");
  useEffect(() => {
    const subscription = player.addListener("statusChange", ({ status }) => {
      if (status === "error") setFailed(true);
    });
    if (player.status === "error") setFailed(true);
    return () => subscription.remove();
  }, [player]);
  if (failed) return <Button label="Couldn’t play video · Retry" onPress={retry} />;
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: "100%", aspectRatio: 16 / 9 }} />;
}

function OpenVideo({ owner, walk, id }: Scope & { id: string }) {
  const { colors } = useTheme();
  const [source, setSource] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setSource(undefined); setAttempt(value => value + 1); };
  useEffect(() => {
    let active = true;
    void openClip({ owner, walk }, id).then(url => {
      if (active) setSource(url);
    }).catch(() => { if (active) setSource(""); });
    return () => { active = false; };
  }, [owner, walk, id, attempt]);
  if (source === undefined) return <Text style={{ color: colors.inkMuted }}>Opening video…</Text>;
  if (!source) return <Button label="Couldn’t open video · Retry" onPress={retry} />;
  return <Stream url={source} retry={retry} />;
}

function MediaList({ owner, walk, media }: Props) {
  const { colors } = useTheme();
  const [clips, setClips] = useState<Clip[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, select] = useState<string>();
  useEffect(() => {
    let active = true;
    async function load() {
      const { rows } = await videos({ owner, walk });
      const items: Clip[] = [];
      const size = 250;
      while (active) {
        const { data, error } = await rows("id,created_at")
          .order("created_at", { ascending: false }).order("id")
          .range(items.length, items.length + size - 1);
        if (error || !data) throw Error();
        items.push(...data);
        if (data.length < size) break;
      }
      if (active) setClips(items);
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [owner, walk, attempt]);

  const local = media.filter(item => item.walkthrough_id === walk && !item.deleted_at);
  const localIds = new Set(local.map(item => item.id));
  const remote = clips?.filter(clip => !localIds.has(clip.id));
  return <>
    {local.length > 0 && <MediaStrip media={local} />}
    {failed ? <Button label="Couldn’t load web videos · Retry" onPress={() => {
      setFailed(false);
      setAttempt(value => value + 1);
    }} /> : !remote ? <Text style={{ color: colors.inkMuted }}>Checking for videos…</Text> :
      !local.length && !remote.length && <Text style={{ color: colors.inkMuted }}>No photos or videos yet.</Text>}
    {remote?.map(clip => <View key={clip.id} style={{ gap: 8 }}>
      <SectionLabel>{new Date(clip.created_at).toLocaleString()}</SectionLabel>
      {selected === clip.id && <OpenVideo owner={owner} walk={walk} id={clip.id} />}
      <Button label={selected === clip.id ? "Close video" : "Open video"}
        onPress={() => select(selected === clip.id ? undefined : clip.id)} />
    </View>)}
  </>;
}

export function HubMedia(props: Props) {
  return <MediaList key={JSON.stringify([props.owner, props.walk])} {...props} />;
}
