// One walk can be recorded on several devices at once (flag
// `multi-device-recording`). Each device makes its own recording. They line up
// by the clock: the server stamps each start, and pauses are kept as audio
// positions, so any moment of any recording maps to one shared timeline.

import type { TranscriptCue } from "./transcript-cues";

/** A pause, at a position in the audio, that lasted `ms` on the clock. */
export type RecordingPauseSpan = { offsetMs: number; ms: number };

/** Voice loudness measured on the device, 0 to 100, one value per step. */
export type RecordingLevelProfile = { stepMs: number; levels: number[] };

export type TimelineRecording = {
  id: string;
  startedAt: string;
  /** Length of the audio itself (pauses not counted). Null while recording. */
  durationMs: number | null;
  pauseSpans?: readonly RecordingPauseSpan[] | null;
  levelProfile?: RecordingLevelProfile | null;
  /** False when no audio file has reached the server (yet). */
  hasAudio?: boolean;
};

export const LEVEL_PROFILE_STEP_MS = 1000;

function sortedPauses(recording: TimelineRecording): RecordingPauseSpan[] {
  return [...(recording.pauseSpans ?? [])]
    .filter(
      (pause) =>
        Number.isFinite(pause.offsetMs) &&
        Number.isFinite(pause.ms) &&
        pause.offsetMs >= 0 &&
        pause.ms > 0,
    )
    .sort((a, b) => a.offsetMs - b.offsetMs);
}

function startMs(recording: TimelineRecording): number {
  return new Date(recording.startedAt).getTime();
}

/** Clock time (ms since epoch) of a position in the recording's audio. */
export function audioOffsetToClockMs(
  recording: TimelineRecording,
  offsetMs: number,
): number {
  let clock = startMs(recording) + offsetMs;
  for (const pause of sortedPauses(recording)) {
    if (pause.offsetMs > offsetMs) break;
    clock += pause.ms;
  }
  return clock;
}

/** Clock stretches that have audio in this recording, in order. */
export function recordingClockSpans(
  recording: TimelineRecording,
): { startMs: number; endMs: number; offsetMs: number }[] {
  if (recording.durationMs === null || recording.durationMs <= 0) return [];
  const start = startMs(recording);
  if (!Number.isFinite(start)) return [];
  const spans: { startMs: number; endMs: number; offsetMs: number }[] = [];
  let audioAt = 0;
  let clockAt = start;
  for (const pause of sortedPauses(recording)) {
    const pauseAt = Math.min(pause.offsetMs, recording.durationMs);
    if (pauseAt > audioAt) {
      spans.push({
        startMs: clockAt,
        endMs: clockAt + (pauseAt - audioAt),
        offsetMs: audioAt,
      });
    }
    clockAt += pauseAt - audioAt + pause.ms;
    audioAt = pauseAt;
  }
  if (recording.durationMs > audioAt) {
    spans.push({
      startMs: clockAt,
      endMs: clockAt + (recording.durationMs - audioAt),
      offsetMs: audioAt,
    });
  }
  return spans;
}

/**
 * The position in the recording's audio heard at a clock time, or null when
 * the recording was paused, not yet started, or already over at that moment.
 */
export function clockMsToAudioOffset(
  recording: TimelineRecording,
  clockMs: number,
): number | null {
  for (const span of recordingClockSpans(recording)) {
    if (clockMs >= span.startMs && clockMs < span.endMs) {
      return span.offsetMs + (clockMs - span.startMs);
    }
  }
  return null;
}

/** The voice level a recording measured at a position in its audio. */
export function levelAtOffset(
  recording: TimelineRecording,
  offsetMs: number,
): number | null {
  const profile = recording.levelProfile;
  if (!profile || !(profile.stepMs > 0) || profile.levels.length === 0) return null;
  const index = Math.floor(offsetMs / profile.stepMs);
  const level = profile.levels[Math.min(index, profile.levels.length - 1)];
  return Number.isFinite(level) ? level : null;
}

export type BestAudioSegment = {
  recordingId: string;
  clockStartMs: number;
  clockEndMs: number;
  /** Where this stretch starts in that recording's audio. */
  offsetMs: number;
};

/**
 * How much clearer another device must be before the pick moves to it. Small
 * differences flip back and forth and make playback jump between rooms' worth
 * of echo, so the pick sticks with the current device unless the other is
 * clearly better.
 */
export const BEST_AUDIO_SWITCH_MARGIN = 8;

function usable(recording: TimelineRecording): boolean {
  return recording.hasAudio !== false;
}

/**
 * Splits the shared timeline into stretches and picks, for each, the device
 * that heard it best: the loudest voice level, with a margin so the pick only
 * moves for a clear gain. A moment heard by one device only always uses that
 * device, so audio from a device that died is filled in by any other.
 */
export function pickBestAudioSegments(
  recordings: readonly TimelineRecording[],
  options: { windowMs?: number; switchMargin?: number } = {},
): BestAudioSegment[] {
  const windowMs = options.windowMs ?? 5000;
  const margin = options.switchMargin ?? BEST_AUDIO_SWITCH_MARGIN;
  const candidates = recordings.filter(usable);
  const spans = candidates.flatMap((recording) =>
    recordingClockSpans(recording).map((span) => ({ recording, span })),
  );
  if (spans.length === 0) return [];

  // Every place where some device starts or stops is a cut, plus a cut every
  // window so the level comparison follows the walk.
  const cuts = new Set<number>();
  for (const { span } of spans) {
    cuts.add(span.startMs);
    cuts.add(span.endMs);
  }
  const first = Math.min(...spans.map(({ span }) => span.startMs));
  const last = Math.max(...spans.map(({ span }) => span.endMs));
  for (let at = first + windowMs; at < last; at += windowMs) cuts.add(at);
  const points = [...cuts].sort((a, b) => a - b);

  const segments: BestAudioSegment[] = [];
  let current: TimelineRecording | null = null;
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    const mid = from + (to - from) / 2;
    const heard = candidates
      .map((recording) => {
        const offset = clockMsToAudioOffset(recording, mid);
        if (offset === null) return null;
        return { recording, level: levelAtOffset(recording, offset) ?? 0 };
      })
      .filter((entry): entry is { recording: TimelineRecording; level: number } =>
        entry !== null,
      );
    if (heard.length === 0) {
      current = null;
      continue;
    }
    heard.sort((a, b) => b.level - a.level || a.recording.id.localeCompare(b.recording.id));
    const loudest = heard[0];
    const stay: { recording: TimelineRecording; level: number } | undefined = current
      ? heard.find((entry) => entry.recording === current) : undefined;
    const pick: TimelineRecording =
      stay && loudest.level - stay.level < margin ? stay.recording : loudest.recording;
    current = pick;

    const offsetMs = clockMsToAudioOffset(pick, from) ?? clockMsToAudioOffset(pick, mid)!;
    const previous = segments[segments.length - 1];
    if (previous && previous.recordingId === pick.id && previous.clockEndMs === from) {
      previous.clockEndMs = to;
    } else {
      segments.push({ recordingId: pick.id, clockStartMs: from, clockEndMs: to, offsetMs });
    }
  }
  return segments;
}

/**
 * Where to play a clock moment from: the best device's recording and the
 * position in it. Used for a Node's audio, so it still plays when the device
 * that made the Node died before its audio reached the server.
 */
export function bestAudioAt(
  recordings: readonly TimelineRecording[],
  clockMs: number,
): { recordingId: string; offsetMs: number } | null {
  const segment = pickBestAudioSegments(recordings).find(
    (entry) => clockMs >= entry.clockStartMs && clockMs < entry.clockEndMs,
  );
  if (!segment) return null;
  return {
    recordingId: segment.recordingId,
    offsetMs: segment.offsetMs + (clockMs - segment.clockStartMs),
  };
}

/**
 * Recordings whose clock stretches overlap or touch within `gapMs` belong to
 * one walk session, recorded on several devices. Returns groups in time order.
 */
export function groupOverlappingRecordings<T extends TimelineRecording>(
  recordings: readonly T[],
  gapMs = 60_000,
): T[][] {
  const withBounds = recordings
    .map((recording) => {
      const start = startMs(recording);
      const spans = recordingClockSpans(recording);
      const end = spans.length ? spans[spans.length - 1].endMs : start;
      // Still recording: it reaches to now.
      return { recording, start, end: recording.durationMs === null ? Infinity : end };
    })
    .filter((entry) => Number.isFinite(entry.start))
    .sort((a, b) => a.start - b.start);
  const groups: T[][] = [];
  let groupEnd = -Infinity;
  for (const entry of withBounds) {
    if (groups.length && entry.start <= groupEnd + gapMs) {
      groups[groups.length - 1].push(entry.recording);
      groupEnd = Math.max(groupEnd, entry.end);
    } else {
      groups.push([entry.recording]);
      groupEnd = entry.end;
    }
  }
  return groups;
}

/** Turns a dBFS reading into the 0-100 level kept in a level profile. */
export function levelFromDbfs(dbfs: number): number {
  if (!Number.isFinite(dbfs)) return 0;
  return Math.round(Math.min(100, Math.max(0, ((dbfs + 60) / 60) * 100)));
}

/**
 * Appends a pause to a recording's list (server side, on Resume). `pausedAt`
 * and `resumedAt` are server times; the audio position is the time recorded
 * before the pause, so device clocks never enter into it.
 */
export function appendPauseSpan(input: {
  pauseSpans: readonly RecordingPauseSpan[] | null;
  startedAt: string;
  pausedAt: string;
  resumedAt: Date;
  pausedDurationBeforeMs: number;
}): RecordingPauseSpan[] {
  const started = new Date(input.startedAt).getTime();
  const paused = new Date(input.pausedAt).getTime();
  const spans = [...(input.pauseSpans ?? [])];
  if (!Number.isFinite(started) || !Number.isFinite(paused)) return spans;
  const offsetMs = Math.max(0, paused - started - Math.max(0, input.pausedDurationBeforeMs));
  const ms = Math.max(0, input.resumedAt.getTime() - paused);
  if (ms > 0) spans.push({ offsetMs, ms });
  return spans;
}

/**
 * Labels that repeat get a number, in the order given (#914): two iPhones on
 * one walk read "Safari on iPhone 1", "Safari on iPhone 2". A label that
 * shows once is left as it is.
 */
export function numberRepeatedLabels(labels: readonly string[]): string[] {
  const total = new Map<string, number>();
  for (const label of labels) total.set(label, (total.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return labels.map((label) => {
    if ((total.get(label) ?? 0) < 2) return label;
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    return `${label} ${n}`;
  });
}

/** Short device name for the top bar: "Chrome on Mac", "Safari on iPhone". */
export function deviceLabelFromUserAgent(userAgent: string, maxTouchPoints = 0): string {
  const ua = userAgent;
  let device = "this device";
  if (/iPhone/.test(ua)) device = "iPhone";
  else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) device = "iPad";
  else if (/Android/.test(ua)) device = /Mobile/.test(ua) ? "Android phone" : "Android tablet";
  else if (/Macintosh|Mac OS X/.test(ua)) device = "Mac";
  else if (/Windows/.test(ua)) device = "Windows PC";
  else if (/CrOS/.test(ua)) device = "Chromebook";
  else if (/Linux/.test(ua)) device = "Linux PC";

  let browser: string | null = null;
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Firefox\/|FxiOS/.test(ua)) browser = "Firefox";
  else if (/Chrome\/|CriOS/.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua)) browser = "Safari";
  return browser ? `${browser} on ${device}` : device;
}

/**
 * Turns level readings taken at audio positions (a phone samples its meter
 * when it can, and an app in the background may skip some) into one value
 * per step. A step with no reading takes the nearest one, so the trace keeps
 * its length and stays lined up with the audio.
 */
export function levelProfileFromSamples(
  samples: readonly { atMs: number; level: number }[],
  durationMs: number,
  stepMs = LEVEL_PROFILE_STEP_MS,
): RecordingLevelProfile | null {
  const usableSamples = samples
    .filter((sample) => Number.isFinite(sample.atMs) && Number.isFinite(sample.level))
    .sort((a, b) => a.atMs - b.atMs);
  const steps = Math.ceil(Math.max(0, durationMs) / stepMs);
  if (usableSamples.length === 0 || steps === 0) return null;
  const levels: number[] = [];
  let cursor = 0;
  for (let step = 0; step < steps; step += 1) {
    const mid = step * stepMs + stepMs / 2;
    while (
      cursor < usableSamples.length - 1 &&
      Math.abs(usableSamples[cursor + 1].atMs - mid) <= Math.abs(usableSamples[cursor].atMs - mid)
    ) {
      cursor += 1;
    }
    levels.push(Math.round(Math.min(100, Math.max(0, usableSamples[cursor].level))));
  }
  return { stepMs, levels };
}

export type SessionTranscriptLine = {
  /** The recording that plays here in "Play the clearest". */
  recordingId: string;
  /** The recording the words came from: another device's when the clearest one has no transcript. */
  textRecordingId: string;
  /** Position in the clearest-audio timeline (segments back to back). */
  playMs: number;
  clockMs: number;
  text: string;
};

/**
 * One transcript for a walk recorded on several devices: for each stretch,
 * the words from the device picked for that stretch. Each device keeps its
 * own transcript; this only chooses between them, so nothing is transcribed
 * twice. A stretch whose device has no transcript takes the words of another
 * device that heard it. A line goes to the stretch its middle falls in, so a
 * sentence is never shown twice.
 */
export function stitchSessionTranscript(
  recordings: readonly TimelineRecording[],
  segments: readonly BestAudioSegment[],
  cuesByRecording: Readonly<Record<string, readonly TranscriptCue[] | undefined>>,
): SessionTranscriptLine[] {
  const byId = new Map(recordings.map((recording) => [recording.id, recording]));
  const lines: SessionTranscriptLine[] = [];
  let playStart = 0;
  for (const segment of segments) {
    const length = segment.clockEndMs - segment.clockStartMs;
    const candidates = [
      segment.recordingId,
      ...recordings.map((recording) => recording.id).filter((id) => id !== segment.recordingId),
    ];
    for (const id of candidates) {
      const recording = byId.get(id);
      const cues = cuesByRecording[id];
      if (!recording || !cues || cues.length === 0) continue;
      const heard = recordingClockSpans(recording).some(
        (span) => span.startMs < segment.clockEndMs && span.endMs > segment.clockStartMs,
      );
      if (!heard) continue;
      for (const cue of cues) {
        const text = cue.text.replace(/\s+/g, " ").trim();
        if (!text) continue;
        const middle = audioOffsetToClockMs(recording, (cue.startMs + cue.endMs) / 2);
        if (middle < segment.clockStartMs || middle >= segment.clockEndMs) continue;
        const clockMs = Math.max(segment.clockStartMs, audioOffsetToClockMs(recording, cue.startMs));
        lines.push({
          recordingId: segment.recordingId,
          textRecordingId: id,
          playMs: playStart + Math.min(length, clockMs - segment.clockStartMs),
          clockMs,
          text,
        });
      }
      break;
    }
    playStart += length;
  }
  return lines;
}
