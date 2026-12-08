"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  groupOverlappingRecordings,
  numberRepeatedLabels,
  pickBestAudioSegments,
  stitchSessionTranscript,
  type BestAudioSegment,
  type SessionTranscriptLine,
  type TimelineRecording,
  type TranscriptCue,
} from "@walkthrough/shared";
import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";
import { isWebFeatureOn } from "@/lib/release-channel";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { formatDuration } from "./audio-recorder";

// One walk recorded on several devices (flag multi-device-recording).
// Under the Audio tab's pager: which devices recorded this stretch, and a
// player that plays the clearest device for each part, moving to another
// device where one stopped or died, and one transcript that takes each
// part's words from the same device.

function toTimeline(recording: AudioRecordingRecord): TimelineRecording {
  return {
    id: recording.id,
    startedAt: recording.started_at,
    durationMs: recording.duration_ms,
    pauseSpans: recording.pause_spans ?? [],
    levelProfile: recording.level_profile ?? null,
    hasAudio: recording.storage_path !== null,
  };
}

/** The other recordings made at the same time as `selected`, it included. */
export function sessionFor(
  recordings: readonly AudioRecordingRecord[],
  selected: AudioRecordingRecord | null,
): AudioRecordingRecord[] {
  if (!selected) return [];
  const finished = recordings.filter(
    (recording) => recording.ended_at !== null && recording.duration_ms !== null,
  );
  const byId = new Map(finished.map((recording) => [recording.id, recording]));
  const group = groupOverlappingRecordings(finished.map(toTimeline), 0).find((g) =>
    g.some((recording) => recording.id === selected.id),
  );
  return (group ?? []).map((recording) => byId.get(recording.id)!).filter(Boolean);
}

function deviceLabel(recording: AudioRecordingRecord): string {
  return recording.device_label ?? "A device";
}

/**
 * The device's name within its session. Two devices of the same kind get a
 * number in start order, so their takes can be told apart (#914).
 */
export function deviceName(
  recording: AudioRecordingRecord,
  session: readonly AudioRecordingRecord[] = [recording],
): string {
  const index = session.findIndex((r) => r.id === recording.id);
  if (index < 0) return deviceLabel(recording);
  return numberRepeatedLabels(session.map(deviceLabel))[index];
}

type Played = { segment: BestAudioSegment; index: number };

function BestAudioPlayer({
  session,
  cuesByRecording,
}: {
  session: AudioRecordingRecord[];
  cuesByRecording: Readonly<Record<string, TranscriptCue[]>>;
}) {
  const timeline = useMemo(() => session.map(toTimeline), [session]);
  const segments = useMemo(() => pickBestAudioSegments(timeline), [timeline]);
  const lines = useMemo(
    () => stitchSessionTranscript(timeline, segments, cuesByRecording),
    [timeline, segments, cuesByRecording],
  );
  const totalMs = segments.reduce((sum, s) => sum + (s.clockEndMs - s.clockStartMs), 0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState<Played | null>(null);
  const [playedMs, setPlayedMs] = useState(0);
  const audios = useRef(new Map<string, HTMLAudioElement>());

  useEffect(() => {
    let cancelled = false;
    const ids = [...new Set(segments.map((s) => s.recordingId))];
    void Promise.all(
      ids.map(async (recordingId) => {
        const result = await getSignedReadUrlForRecordingAction({ recordingId }).catch(
          () => null,
        );
        return [recordingId, result?.ok ? result.signedReadUrl : null] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      if (entries.some(([, url]) => url === null)) {
        setError("Some of this audio couldn't load.");
      }
      setUrls(
        Object.fromEntries(entries.filter((entry): entry is [string, string] => !!entry[1])),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [segments]);

  function play(index: number, intoMs = 0) {
    const segment = segments[index];
    if (!segment) {
      setPlaying(false);
      setNow(null);
      return;
    }
    for (const audio of audios.current.values()) audio.pause();
    const audio = audios.current.get(segment.recordingId);
    if (!audio || !urls[segment.recordingId]) {
      play(index + 1);
      return;
    }
    audio.currentTime = (segment.offsetMs + intoMs) / 1000;
    void audio.play().catch(() => setPlaying(false));
    setNow({ segment, index });
    setPlaying(true);
  }

  function onTime(recordingId: string) {
    if (!now || now.segment.recordingId !== recordingId) return;
    const audio = audios.current.get(recordingId);
    if (!audio) return;
    const intoMs = audio.currentTime * 1000 - now.segment.offsetMs;
    const length = now.segment.clockEndMs - now.segment.clockStartMs;
    const before = segments
      .slice(0, now.index)
      .reduce((sum, s) => sum + (s.clockEndMs - s.clockStartMs), 0);
    setPlayedMs(before + Math.min(Math.max(0, intoMs), length));
    if (intoMs >= length) play(now.index + 1);
  }

  function seek(playMs: number) {
    let before = 0;
    for (let index = 0; index < segments.length; index += 1) {
      const length = segments[index].clockEndMs - segments[index].clockStartMs;
      if (playMs < before + length) {
        setPlayedMs(playMs);
        play(index, playMs - before);
        return;
      }
      before += length;
    }
  }

  function toggle() {
    if (playing && now) {
      audios.current.get(now.segment.recordingId)?.pause();
      setPlaying(false);
      return;
    }
    if (now) {
      const audio = audios.current.get(now.segment.recordingId);
      void audio?.play().catch(() => setPlaying(false));
      setPlaying(true);
      return;
    }
    setPlayedMs(0);
    play(0);
  }

  const nowDevice = now
    ? deviceName(session.find((r) => r.id === now.segment.recordingId)!, session)
    : null;
  const ready = Object.keys(urls).length > 0;

  return (
    <>
    <div className="flex items-center gap-2" data-testid="best-audio-player">
      {Object.entries(urls).map(([recordingId, url]) => (
        <audio
          key={recordingId}
          src={url}
          preload="metadata"
          className="hidden"
          aria-hidden
          ref={(element) => {
            if (element) audios.current.set(recordingId, element);
            else audios.current.delete(recordingId);
          }}
          onTimeUpdate={() => onTime(recordingId)}
          onEnded={() => now && now.segment.recordingId === recordingId && play(now.index + 1)}
        />
      ))}
      <button
        type="button"
        onClick={toggle}
        disabled={!ready}
        aria-label={playing ? "Pause the clearest audio" : "Play the clearest audio"}
        className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-50"
      >
        {playing ? "Pause" : "Play the clearest"}
      </button>
      <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
        {formatDuration(playedMs)} / {formatDuration(totalMs)}
      </span>
      {nowDevice ? (
        <span className="truncate text-[11px] text-[var(--text-muted)]">From {nowDevice}</span>
      ) : null}
      {error ? <span className="text-[11px] text-[var(--danger-text)]">{error}</span> : null}
    </div>
    <SessionTranscript
      session={session}
      lines={lines}
      cuesByRecording={cuesByRecording}
      playedMs={now ? playedMs : null}
      canSeek={ready}
      onSeek={seek}
    />
    </>
  );
}

export function sessionTranscriptText(
  lines: readonly SessionTranscriptLine[],
  session: readonly AudioRecordingRecord[],
): string {
  const out: string[] = [];
  let device: string | null = null;
  for (const line of lines) {
    const name = deviceName(session.find((r) => r.id === line.textRecordingId) ?? session[0], session);
    if (name !== device) {
      out.push(`${out.length > 0 ? "\n" : ""}[${formatDuration(line.playMs)}] ${name}`);
      device = name;
    }
    out.push(line.text);
  }
  return out.join("\n");
}

function SessionTranscript({
  session,
  lines,
  cuesByRecording,
  playedMs,
  canSeek,
  onSeek,
}: {
  session: AudioRecordingRecord[];
  lines: SessionTranscriptLine[];
  cuesByRecording: Readonly<Record<string, TranscriptCue[]>>;
  playedMs: number | null;
  canSeek: boolean;
  onSeek: (playMs: number) => void;
}) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const missing = session.filter((recording) => !cuesByRecording[recording.id]?.length);
  let current = -1;
  if (playedMs !== null) {
    lines.forEach((line, index) => {
      if (line.playMs <= playedMs) current = index;
    });
  }

  if (lines.length === 0) {
    return (
      <p className="text-[11px] text-[var(--text-muted)]" data-testid="session-transcript-empty">
        Transcribe these recordings to see one transcript made from the clearest audio.
      </p>
    );
  }

  function copy() {
    void navigator.clipboard
      .writeText(sessionTranscriptText(lines, session))
      .then(() => setCopied("copied"))
      .catch(() => setCopied("failed"))
      .finally(() => window.setTimeout(() => setCopied("idle"), 1600));
  }

  return (
    <div className="flex flex-col gap-1.5" data-testid="session-transcript">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-[var(--text-primary)]">
          Transcript from the clearest audio
        </p>
        <button
          type="button"
          onClick={copy}
          className="rounded-md px-2 py-1 text-[11px] text-[var(--text-secondary)]"
        >
          {copied === "copied" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy"}
        </button>
      </div>
      {missing.length > 0 ? (
        <p className="text-[11px] text-[var(--text-muted)]">
          {`No transcript yet from ${missing.map((recording) => deviceName(recording, session)).join(", ")}. Its parts use another device's words until it's transcribed.`}
        </p>
      ) : null}
      <ol className="flex max-h-64 flex-col overflow-y-auto">
        {lines.map((line, index) => {
          const name = deviceName(
            session.find((r) => r.id === line.textRecordingId) ?? session[0],
            session,
          );
          const firstFromDevice =
            index === 0 || lines[index - 1].textRecordingId !== line.textRecordingId;
          return (
            <li key={`${line.textRecordingId}-${line.clockMs}-${index}`}>
              {firstFromDevice ? (
                <p className="px-2 pt-1.5 text-[10px] text-[var(--text-muted)]">{name}</p>
              ) : null}
              <button
                type="button"
                disabled={!canSeek}
                onClick={() => onSeek(line.playMs)}
                aria-current={index === current ? "true" : undefined}
                className={`flex w-full gap-2 rounded-md px-2 py-1 text-left text-[12px] leading-5 ${
                  index === current
                    ? "bg-[var(--accent-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                  {formatDuration(line.playMs)}
                </span>
                <span>{line.text}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const NO_CUES: Readonly<Record<string, TranscriptCue[]>> = {};

export function MultiDeviceSession({
  recordings,
  selected,
  cuesByRecording = NO_CUES,
}: {
  recordings: readonly AudioRecordingRecord[];
  selected: AudioRecordingRecord | null;
  cuesByRecording?: Readonly<Record<string, TranscriptCue[]>>;
}) {
  // Server and browser agree on the flag by release channel; only a tester's
  // local override differs, and that just shows or hides this box.
  const [enabled] = useState(() => isWebFeatureOn("multi-device-recording"));
  const session = useMemo(() => sessionFor(recordings, selected), [recordings, selected]);
  if (!enabled || session.length < 2) return null;
  const names = numberRepeatedLabels(session.map(deviceLabel));
  return (
    <div
      className="flex flex-col gap-2 rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-2"
      data-testid="multi-device-session"
    >
      <p className="text-[12px] text-[var(--text-secondary)]">
        Recorded on {session.length} devices: {names.join(", ")}
      </p>
      <BestAudioPlayer session={session} cuesByRecording={cuesByRecording} />
    </div>
  );
}
