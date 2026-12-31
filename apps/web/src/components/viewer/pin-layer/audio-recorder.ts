"use client";

import { seekableSound } from "@/vendor/survey-viewer/src/utils/seekableSound.js";

export type AudioRecorderHandle = {
  stop: () => Promise<{
    blob: Blob;
    mimeType: string;
    fileExtension: string;
    durationMs: number;
    /** What this device keeps it under already (keep-while-recording.ts). */
    localId?: string;
  }>;
  /** What was said until now. Null before the first second. */
  soFar: () => { blob: Blob; mimeType: string; fileExtension: string } | null;
  cancel: () => void;
  pause: () => void;
  resume: () => void;
  isPaused: () => boolean;
  getElapsedMs: () => number;
  /**
   * 03.5-09 polish: instantaneous mic-input level for the recording UI's level
   * meter — 0 = silence, 1 = clipping. Computed from a Web Audio AnalyserNode
   * tapped off the same MediaStream the recorder is consuming. Cheap to call
   * on every animation frame; returns the time-domain RMS scaled to 0..1.
   */
  getLevel: () => number;
  /**
   * 03.5-09d: live time-domain waveform samples (Uint8 byte values centred on
   * 128). Caller passes in a Uint8Array of any size; the recorder fills it
   * with the latest analyser snapshot. Returns the same buffer for chaining.
   * Used by the UI to draw an oscilloscope-style waveform.
   */
  readWaveform: (out: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;
};

/**
 * Start a live audio recording via the browser MediaRecorder API.
 *
 * Codec detection ladder (RESEARCH.md Common Operation 3):
 *   1. audio/webm;codecs=opus  — Chrome/Firefox/Edge; smallest + best quality
 *   2. audio/mp4                — Safari / iOS WebView
 *   3. ""                       — browser default (fallback)
 *
 * Throws NotAllowedError / PermissionDeniedError if mic permission is denied.
 */
export async function startAudioRecording(): Promise<AudioRecorderHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/mp4")
      ? "audio/mp4"
      : ""; // browser default

  const fileExtension = mimeType.includes("mp4") ? "m4a" : "webm";

  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.addEventListener("dataavailable", (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  });

  // 03.5-09 polish: AnalyserNode for the live level meter. Time-domain bytes
  // are cheap to sample on every animation frame; we compute RMS once per
  // call and return 0..1 so the UI can render bars without owning Web Audio
  // state itself. AudioContext is created lazily and torn down with the
  // stream so the mic indicator clears on stop/cancel.
  type LevelTap = { ctx: AudioContext; analyser: AnalyserNode; data: Uint8Array<ArrayBuffer> };
  let levelTap: LevelTap | null = null;
  try {
    const AudioCtor: typeof AudioContext | undefined =
      typeof window !== "undefined"
        ? window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (AudioCtor) {
      const ctx = new AudioCtor();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.4;
      source.connect(analyser);
      levelTap = {
        ctx,
        analyser,
        // Explicit ArrayBuffer backing so the Uint8Array type matches
        // `getByteTimeDomainData`'s strict `Uint8Array<ArrayBuffer>` parameter
        // (TS lib.dom.d.ts narrowed in recent versions).
        data: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
      };
    }
  } catch {
    // AudioContext unsupported (legacy browsers) — meter just stays flat.
    levelTap = null;
  }

  function readWaveform(out: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
    if (!levelTap) {
      // No analyser → fill with the centre line so the wave renders flat.
      out.fill(128);
      return out;
    }
    levelTap.analyser.getByteTimeDomainData(out);
    return out;
  }

  function readLevel(): number {
    if (!levelTap) return 0;
    levelTap.analyser.getByteTimeDomainData(levelTap.data);
    // Time-domain values are 0..255 centred on 128; compute RMS deviation
    // from centre, normalize so a typical speaking voice lands ~0.2..0.5
    // and shouts approach 1.
    let sumSq = 0;
    for (let i = 0; i < levelTap.data.length; i++) {
      const v = (levelTap.data[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / levelTap.data.length);
    // Scale up — RMS rarely exceeds ~0.3 for normal speech.
    return Math.min(1, rms * 3);
  }

  function teardownLevelTap() {
    if (!levelTap) return;
    try {
      levelTap.analyser.disconnect();
    } catch {
      /* noop */
    }
    void levelTap.ctx.close().catch(() => {});
    levelTap = null;
  }

  const startedAt = performance.now();
  // Pause-aware elapsed accounting. `pausedAccumMs` is the total wall-time
  // spent paused across all pause/resume cycles in this session; `pausedAt`
  // is the timestamp of the current pause (null while running). getElapsedMs
  // subtracts both so the UI clock freezes during pause.
  let pausedAccumMs = 0;
  let pausedAt: number | null = null;

  // stoppedPromise resolves once the "stop" event fires and all tracks are released.
  const stoppedPromise = new Promise<Blob>((resolve) => {
    recorder.addEventListener("stop", () => {
      // RESEARCH.md pitfall: stop the tracks on the stream so the browser mic
      // indicator clears immediately after recording ends.
      stream.getTracks().forEach((t) => t.stop());
      teardownLevelTap();
      console.log("[audio-recorder] stop:complete", { mimeType: recorder.mimeType });
      resolve(seekableSound(new Blob(chunks, { type: recorder.mimeType })));
    });
  });

  // Emit a chunk every 1s — gives incremental data for future streaming (RESEARCH.md).
  recorder.start(1000);
  console.log("[audio-recorder] start", { mimeType: recorder.mimeType, fileExtension });

  function getElapsedMs(): number {
    const now = performance.now();
    const liveSpan = (pausedAt ?? now) - startedAt;
    return liveSpan - pausedAccumMs;
  }

  return {
    stop: async () => {
      // If we're paused, MediaRecorder.stop() still fires "stop" and yields
      // the chunks captured before pause — exactly what we want. No resume
      // needed. Capture the elapsed BEFORE the recorder state changes so the
      // duration reflects only live recording time, not the post-pause gap.
      const elapsedAtStop = getElapsedMs();
      console.log("[audio-recorder] stop:requested", { elapsedMs: elapsedAtStop, paused: pausedAt !== null });
      if (recorder.state !== "inactive") recorder.stop();
      const blob = await stoppedPromise;
      return {
        blob,
        mimeType: recorder.mimeType,
        fileExtension,
        durationMs: elapsedAtStop,
      };
    },
    cancel: () => {
      console.log("[audio-recorder] cancel");
      if (recorder.state !== "inactive") recorder.stop();
      // Release mic indicator immediately on cancel (RESEARCH.md pitfall).
      stream.getTracks().forEach((t) => t.stop());
      teardownLevelTap();
    },
    soFar: () =>
      chunks.length > 0
        ? { blob: new Blob(chunks, { type: recorder.mimeType }), mimeType: recorder.mimeType, fileExtension }
        : null,
    pause: () => {
      if (recorder.state !== "recording") return;
      recorder.pause();
      pausedAt = performance.now();
      console.log("[audio-recorder] pause", { elapsedMs: getElapsedMs() });
    },
    resume: () => {
      if (recorder.state !== "paused") return;
      if (pausedAt !== null) {
        pausedAccumMs += performance.now() - pausedAt;
        pausedAt = null;
      }
      recorder.resume();
      console.log("[audio-recorder] resume", { elapsedMs: getElapsedMs(), pausedAccumMs });
    },
    isPaused: () => recorder.state === "paused",
    getElapsedMs,
    getLevel: readLevel,
    readWaveform,
  };
}

/** Format milliseconds as "MM:SS" with zero-padded minutes and seconds. No hours. */
export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}
