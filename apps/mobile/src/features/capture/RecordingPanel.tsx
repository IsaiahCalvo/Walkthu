import { SkeletonRows } from "./Skeleton";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { setStringAsync } from "expo-clipboard";
import { Button, SectionLabel } from "@/components/ui";
import { useTheme } from "@/appearance";
import { database } from "@/storage/localDatabase";
import { fallbackMeetingSections } from "@walkthrough/shared";

import { Playback, recordingClient as client } from "./RecordingPlayback";

type Take = { id: string; started_at: string; storage_path: string | null; local_path?: string; summary?: string };
function plainText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as { text?: unknown; content?: unknown; type?: unknown };
  if (typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  if (node.type === "listItem" && Array.isArray(node.content)) return "• " + node.content.map(plainText).join("\n");
  return Array.isArray(node.content) ? node.content.map(plainText).join(node.type === "paragraph" ? "" : "\n") : "";
}

function summaryText(insight: { document_json: unknown; summary: string | null; sections: unknown;
  talking_points: unknown; next_steps: unknown }, actionItems: { title: string }[]) {
  const edited = plainText(insight.document_json).trim();
  if (edited) return edited;
  function lines(items: unknown) {
    return Array.isArray(items) ? items.filter(i => typeof i === "string").map(item => "• " + item).join("\n") : "";
  }
  if (Array.isArray(insight.sections)) {
    const sections = insight.sections.filter(section => section && typeof section === "object").map(section =>
      [section.title, section.body, lines(section.items)].filter(value => typeof value === "string" && value).join("\n")).filter(Boolean);
    if (sections.length) return sections.join("\n\n");
  }
  const strings = (items: unknown): string[] => Array.isArray(items) ? items.filter(i => typeof i === "string") : [];
  return fallbackMeetingSections({ summary: insight.summary, talkingPoints: strings(insight.talking_points),
    nextSteps: strings(insight.next_steps), actionItems })
    .filter(section => section.body || section.items.length)
    .map(section => [section.title, section.body, lines(section.items)].filter(Boolean).join("\n")).join("\n\n");
}

function Summary({ text }: { text: string }) {
  const { colors } = useTheme();
  const [copy, setCopy] = useState("Copy summary");
  useEffect(() => {
    if (copy === "Copy summary") return;
    const timer = setTimeout(() => setCopy("Copy summary"), 1800);
    return () => clearTimeout(timer);
  }, [copy]);
  return <>
    <Text selectable style={{ color: colors.ink, lineHeight: 21 }}>{text}</Text>
    <Button label={copy} onPress={() => void setStringAsync(text)
      .then(ok => setCopy(ok ? "Copied" : "Couldn’t copy · Retry"))
      .catch(() => setCopy("Couldn’t copy · Retry"))} />
  </>;
}

type Props = { owner: string; walk: string; summary: boolean };
export function RecordingPanel(props: Props) {
  return <Recordings key={JSON.stringify([props.owner, props.walk, props.summary])} {...props} />;
}

function Recordings({ owner, walk, summary }: Props) {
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
      if (active && !summary && local.length) setTakes(local);
      const api = await client(owner);
      const { data, error } = await api.from("audio_recordings").select("id,started_at,storage_path")
        .eq("walkthrough_id", walk).is("deleted_at", null).not("ended_at", "is", null).order("started_at", { ascending: false });
      if (error || !data) throw Error();
      const all = new Map<string, Take>();
      for (const item of [...data, ...local]) all.set(item.id, item);
      if (summary) {
        const insights = await api.from("transcript_insights").select("recording_id,summary,document_json,sections,talking_points,next_steps")
          .eq("walkthrough_id", walk).is("deleted_at", null).eq("is_current", true).order("created_at", { ascending: false });
        if (insights.error) throw Error();
        // Web groups action items across all transcripts for one recording.
        // Only legacy summaries need these. Edited documents are authoritative.
        const tasks = new Map<string, { title: string }[]>();
        if (insights.data.some(item => !plainText(item.document_json).trim() && !item.sections?.length)) {
          try {
            const [transcripts, actions] = await Promise.all([
              api.from("transcripts").select("id,recording_id").eq("walkthrough_id", walk).is("deleted_at", null),
              api.from("action_items").select("id,transcript_id,title,status,created_at")
                .eq("walkthrough_id", walk).is("deleted_at", null).order("created_at", { ascending: false }),
            ]);
            if (transcripts.error || actions.error) throw Error();
            const recordings = new Map(transcripts.data.map(row => [row.id, row.recording_id]));
            for (const action of actions.data) {
              const id = recordings.get(action.transcript_id);
              if (!id) continue;
              if (!tasks.has(id)) tasks.set(id, []);
              tasks.get(id)!.push(action);
            }
          } catch { if (active) setFailed(true); }
        }
        for (const insight of insights.data) {
          const take = all.get(insight.recording_id);
          if (take && !take.summary) take.summary = summaryText(insight, tasks.get(take.id) ?? []);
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
      !takes?.length && (takes ? <Text style={{ color: colors.inkMuted }}>No completed recordings yet.</Text>
        : <SkeletonRows count={3} height={56} label="Loading recordings" />)}
    {takes?.map(t => <View key={t.id} style={{ gap: 8 }}>
      <SectionLabel>{recordingLabel(t.started_at, (t as { duration_ms?: number | null }).duration_ms)}</SectionLabel>
      {summary ? t.summary ? <Summary text={t.summary} /> :
        <Text style={{ color: colors.inkMuted }}>{t.local_path ? "Sync this recording to get a summary." : "No summary yet. Transcribe this recording on the web."}</Text> :
        selected === t.id && source ? <Playback key={source} owner={owner} walk={walk} recording={t.id} url={source} close={() => { select(undefined); setSource(undefined); }} /> :
        <Button label={selected === t.id ? unavailable ? "Audio unavailable · Close" : "Loading… · Cancel" : "Open recording"}
          onPress={() => { setSource(undefined); setUnavailable(false); select(selected === t.id ? undefined : t.id); }} />}
    </View>)}
  </>;
}

/** "Dec 16, 3:04 PM · 12:31": the date, the time and the length, never seconds of the clock. */
export function recordingLabel(startedAt: string, durationMs?: number | null) {
  const when = new Date(startedAt);
  const date = when.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const time = when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (!(typeof durationMs === "number" && durationMs > 0)) return `${date}, ${time}`;
  const total = Math.round(durationMs / 1000);
  const length = total >= 3600
    ? `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
    : `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  return `${date}, ${time} · ${length}`;
}
