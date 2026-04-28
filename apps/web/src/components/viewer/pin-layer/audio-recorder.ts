"use client";

export type AudioRecorderHandle = {
  stop: () => Promise<{ blob: Blob; mimeType: string; fileExtension: string; durationMs: number }>;
  cancel: () => void;
  getElapsedMs: () => number;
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

  const startedAt = performance.now();

  // stoppedPromise resolves once the "stop" event fires and all tracks are released.
  const stoppedPromise = new Promise<Blob>((resolve) => {
    recorder.addEventListener("stop", () => {
      // RESEARCH.md pitfall: stop the tracks on the stream so the browser mic
      // indicator clears immediately after recording ends.
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: recorder.mimeType }));
    });
  });

  // Emit a chunk every 1s — gives incremental data for future streaming (RESEARCH.md).
  recorder.start(1000);

  return {
    stop: async () => {
      if (recorder.state !== "inactive") recorder.stop();
      const blob = await stoppedPromise;
      return {
        blob,
        mimeType: recorder.mimeType,
        fileExtension,
        durationMs: performance.now() - startedAt,
      };
    },
    cancel: () => {
      if (recorder.state !== "inactive") recorder.stop();
      // Release mic indicator immediately on cancel (RESEARCH.md pitfall).
      stream.getTracks().forEach((t) => t.stop());
    },
    getElapsedMs: () => performance.now() - startedAt,
  };
}

/** Format milliseconds as "MM:SS" with zero-padded minutes and seconds. No hours. */
export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}
