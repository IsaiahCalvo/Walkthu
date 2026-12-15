import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Button } from "@/components/ui";
import { useTheme } from "@/appearance";
import { createMobileSupabaseReplayClient, supabase } from "@/lib/supabase";

export async function recordingClient(owner: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || owner !== session.user.id) throw Error();
  return createMobileSupabaseReplayClient(session.access_token);
}

function clock(seconds: number) {
  const total = Math.floor(Math.max(0, seconds));
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

type Scope = { owner: string; walk: string; recording: string };
type Cue = { speaker?: string; cue_index: number; start_ms: number; end_ms: number; text: string };
const PAGE = 40;

function Transcript({ owner, walk, recording, time, seek }: Scope & { time: number; seek: (seconds: number) => void }) {
  const { colors } = useTheme();
  const [kind, choose] = useState<"cleaned" | "raw">("cleaned");
  const [page, changePage] = useState(0);
  const [retry, refresh] = useState(0);
  const [result, setResult] = useState<Cue[] | "error">();
  useEffect(() => {
    let active = true;
    setResult(undefined);
    async function read() {
      const db = await recordingClient(owner);
      const transcript = await db.from("transcripts").select("id").eq("walkthrough_id", walk)
        .eq("recording_id", recording).eq("kind", kind).eq("is_current", true).is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (transcript.error) throw Error();
      if (!transcript.data || !active) return [];
      const transcriptId = transcript.data.id;
      const start = page * PAGE;
      const rows = (columns: string) => db.from("transcript_cues").select(columns)
        .eq("transcript_id", transcriptId).eq("recording_id", recording).is("deleted_at", null)
        .order("cue_index").range(start, start + PAGE);
      const columns = "cue_index,start_ms,end_ms,text";
      let cues = await rows(columns + ",speaker");
      if (cues.error?.code === "42703") cues = await rows(columns);
      if (cues.error) throw Error();
      return cues.data as unknown as Cue[];
    }
    void read().then(cues => { if (active) setResult(cues); }).catch(() => { if (active) setResult("error"); });
    return () => { active = false; };
  }, [owner, walk, recording, page, kind, retry]);

  return <>
    <View style={{ flexDirection: "row", gap: 6 }}>
      {(["cleaned", "raw"] as const).map(option =>
        <Button key={option} label={option === "raw" ? "Raw" : "Cleaned"} style={{ flex: 1 }}
          kind={kind === option ? "primary" : "secondary"} onPress={() => { choose(option); changePage(0); }} />)}
    </View>
    {result === "error" ? <Button label="Couldn’t load transcript · Retry" onPress={() => refresh(n => n + 1)} /> :
      !result ? <Text style={{ color: colors.inkMuted }}>Loading transcript…</Text> :
      <>
        {!result.length && <Text style={{ color: colors.inkMuted }}>No timed lines in this transcript.</Text>}
        {result.slice(0, PAGE).map(cue => {
          const current = cue.start_ms <= time * 1000 && time * 1000 < cue.end_ms;
          return <Pressable key={cue.cue_index} accessibilityRole="button" accessibilityState={{ selected: current }}
            accessibilityLabel={"Go to " + clock(cue.start_ms / 1000) + ", " + cue.text}
            onPress={() => seek(cue.start_ms / 1000)}
            style={{ minHeight: 44, borderRadius: 8, padding: 8, backgroundColor: current ? colors.accentTint : colors.paperRaised }}>
            <Text style={{ color: colors.inkMuted }}>{clock(cue.start_ms / 1000)}{cue.speaker ? " · " + cue.speaker : ""}</Text>
            <Text style={{ color: colors.ink }}>{cue.text}</Text>
          </Pressable>;
        })}
        {page > 0 && <Button label="Earlier lines" onPress={() => changePage(n => n - 1)} />}
        {result.length > PAGE && <Button label="Later lines" onPress={() => changePage(n => n + 1)} />}
      </>}
  </>;
}

const rates = [0.5, 1, 1.5, 2] as const;

export function Playback({ url, close, ...scope }: Scope & { url: string; close: () => void }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const { colors } = useTheme();
  const [showTranscript, toggle] = useState(false);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const seekId = useRef(0);
  useEffect(() => () => { seekId.current++; }, [player]);
  const time = Number.isFinite(status.currentTime) ? status.currentTime : 0;
  const duration = Number.isFinite(status.duration) && status.duration > 0 ? status.duration : 0;
  const enabled = status.isLoaded && duration > 0;
  async function seek(seconds: number, resume = false) {
    if (!enabled) return;
    const id = ++seekId.current;
    setFailed(false);
    try {
      await player.seekTo(Math.max(0, Math.min(seconds, duration)));
      if (resume && id === seekId.current) player.play();
    } catch { if (id === seekId.current) setFailed(true); }
  }
  if (status.error) return <Button label="Audio unavailable · Close" onPress={close} />;
  return <>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <Text style={{ color: colors.ink, fontVariant: ["tabular-nums"] }}>
        {status.isLoaded ? clock(time) + " / " + (duration ? clock(duration) : "–:––") : "Loading audio…"}
      </Text>
      <Button label="Close recording" kind="quiet" onPress={close} />
    </View>
    <Pressable accessibilityRole="adjustable" accessibilityLabel="Audio position" disabled={!enabled}
      accessibilityValue={{ min: 0, max: duration, now: Math.min(time, duration), text: clock(time) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) => void seek(time + (nativeEvent.actionName === "increment" ? 15 : -15))}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      onPress={e => { if (width) void seek(e.nativeEvent.locationX / width * duration); }}
      style={{ height: 44, justifyContent: "center" }}>
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: colors.ruleStrong }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.accent,
          width: enabled ? `${Math.min(100, Math.max(0, time / duration * 100))}%` : 0 }} />
      </View>
    </Pressable>
    <View style={{ flexDirection: "row", gap: 6 }}>
      <Button disabled={!enabled} label="−15 s" onPress={() => void seek(time - 15)} />
      <Button disabled={!status.isLoaded} style={{ flex: 1 }} kind="primary" label={status.playing ? "Pause" : "Play"} onPress={() => {
        if (status.playing) player.pause();
        else if (duration && time >= duration) void seek(0, true);
        else player.play();
      }} />
      <Button disabled={!enabled} label="+15 s" onPress={() => void seek(time + 15)} />
    </View>
    {failed && <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>Couldn’t seek. Try again.</Text>}
    <View style={{ flexDirection: "row", gap: 6 }}>
      {rates.map(rate => <Button key={rate} disabled={!status.isLoaded} label={rate + "×"}
        style={{ flex: 1 }} kind={rate === status.playbackRate ? "primary" : "secondary"}
        onPress={() => player.setPlaybackRate(rate)} />)}
    </View>
    <Button label={showTranscript ? "Hide transcript" : "Show transcript"} onPress={() => toggle(!showTranscript)} />
    {showTranscript && <Transcript {...scope} time={time} seek={seconds => void seek(seconds)} />}
  </>;
}
