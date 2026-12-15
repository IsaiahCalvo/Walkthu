import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Button, SectionLabel } from "@/components/ui";
import { useTheme } from "@/appearance";
import { database } from "@/storage/localDatabase";
import { createMobileSupabaseReplayClient, supabase } from "@/lib/supabase";

type Take = { id: string; started_at: string; storage_path: string | null; local_path?: string; summary?: string };
async function client(owner: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || owner !== session.user.id) throw Error();
  return createMobileSupabaseReplayClient(session.access_token);
}
function plainText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as { text?: unknown; content?: unknown; type?: unknown };
  if (typeof node.text === "string") return node.text;
  return Array.isArray(node.content) ? node.content.map(plainText).join(node.type === "paragraph" ? "" : "\n") : "";
}

function Playback({ url, close }: { url: string; close: () => void }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const { colors } = useTheme();
  if (status.error) return <Button label="Audio unavailable · Close" onPress={close} />;
  return <>
    <Button label="Close recording" onPress={close} />
    <Text style={{ color: colors.ink }}>{status.isLoaded ? Math.floor(status.currentTime) + " / " + Math.floor(status.duration) + " s" : "Loading audio…"}</Text>
    <Button disabled={!status.isLoaded} label={status.playing ? "Pause" : "Play"} onPress={() => {
      if (status.playing) player.pause();
      else { if (status.currentTime >= status.duration) void player.seekTo(0); player.play(); }
    }} />
  </>;
}

export function RecordingPanel({ owner, walk, summary }: { owner: string; walk: string; summary: boolean }) {
  const { colors } = useTheme();
  const [takes, setTakes] = useState<Take[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [selected, select] = useState<string>();
  const [source, setSource] = useState<string>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const db = await database();
      const local = await db.getAllAsync<Take>(
        "select id, started_at, local_path, storage_path from audio_recordings where owner_id = ? and walkthrough_id = ? and upload_state <> 'attached'",
        [owner, walk]);
      if (active && !summary) setTakes(local);
      const api = await client(owner);
      const { data, error } = await api.from("audio_recordings").select("id,started_at,storage_path")
        .eq("walkthrough_id", walk).is("deleted_at", null).not("ended_at", "is", null).order("started_at", { ascending: false });
      if (error || !data) throw Error();
      const all = new Map<string, Take>();
      for (const item of [...local, ...data]) all.set(item.id, item);
      if (summary) {
        const insights = await api.from("transcript_insights").select("recording_id,summary,document_json")
          .eq("walkthrough_id", walk).is("deleted_at", null).eq("is_current", true).order("created_at", { ascending: false });
        if (insights.error) throw Error();
        for (const insight of insights.data) {
          const take = all.get(insight.recording_id);
          if (take && !take.summary) take.summary = plainText(insight.document_json).trim() || insight.summary;
        }
      }
      if (active) setTakes([...all.values()].sort((a,b) => b.started_at.localeCompare(a.started_at)));
    }
    void load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [owner, walk, summary, attempt]);
  useEffect(() => {
    let active = true;
    const item = takes?.find(t => t.id === selected);
    if (!item) return;
    async function resolve(t: Take) {
      if (t.local_path) return t.local_path;
      if (!t.storage_path) throw Error();
      const result = await (await client(owner)).storage.from("walkthrough-assets").createSignedUrl(t.storage_path, 3600);
      if (result.error) throw Error();
      return result.data.signedUrl;
    }
    void resolve(item).then(uri => { if (active) setSource(uri); }).catch(() => { if (active) setUnavailable(true); });
    return () => { active = false; };
  }, [owner, takes, selected]);
  return <>
    {failed ? <Button label="Couldn’t refresh recordings · Retry" onPress={() => { setFailed(false); retry(n => n + 1); }} /> :
      !takes?.length && <Text style={{ color: colors.inkMuted }}>{takes ? "No completed recordings yet." : "Loading recordings…"}</Text>}
    {takes?.map(t => <View key={t.id} style={{ gap: 8 }}>
      <SectionLabel>{new Date(t.started_at).toLocaleString()}</SectionLabel>
      {summary ? <Text selectable style={{ color: colors.ink }}>{t.summary || "No summary yet. Transcribe this recording on the web."}</Text> :
        selected === t.id && source ? <Playback url={source} close={() => { select(undefined); setSource(undefined); }} /> :
        <Button label={selected === t.id ? unavailable ? "Audio unavailable · Close" : "Loading… · Cancel" : "Open recording"}
          onPress={() => { setSource(undefined); setUnavailable(false); select(selected === t.id ? undefined : t.id); }} />}
    </View>)}
  </>;
}
