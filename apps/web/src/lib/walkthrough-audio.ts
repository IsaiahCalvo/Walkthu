"use client";

import {
  attachWalkthroughRecordingStoragePathAction,
  createWalkthroughRecordingUploadUrlAction,
} from "@/app/actions/audio-actions";

// Web walkthrough-audio capture using the browser MediaRecorder API. The
// existing pin-audio path uploads per-pin clips; this helper handles the
// walkthrough-wide master recording (one Opus/WebM blob per Start→Stop
// session) and finalizes its `audio_recordings.storage_path` row when done.
//
// The mic stream is OWNED by the caller (recording-toggle.tsx already opens
// it for the level meter). We just attach a MediaRecorder to that same
// stream — opening a second getUserMedia would prompt the user twice and
// duplicate the OS mic indicator.

export type WalkthroughRecorderHandle = {
  pause(): void;
  resume(): void;
  /**
   * Stops the underlying MediaRecorder, gathers all chunks, uploads the blob
   * to Supabase Storage, and finalizes the audio_recordings row. Returns
   * once the upload + finalize have settled.
   */
  stopAndUpload(): Promise<StopAndUploadResult>;
  /**
   * Throw away whatever was captured (called when something failed
   * server-side and we just want to free the OS mic). Does NOT upload.
   */
  abort(): void;
};

export type StopAndUploadResult =
  | { ok: true; storagePath: string; sizeBytes: number; mimeType: string }
  | { ok: false; reason: string };

// Opus in WebM is the universally-supported web codec; Safari requires mp4.
// MediaRecorder.isTypeSupported handles capability sniffing — pick the first
// MIME the browser actually advertises. Falls back to undefined which lets
// the browser choose (last resort).
function pickMimeType(): string | undefined {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
  ];
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return undefined;
}

/**
 * Attach a MediaRecorder to an existing mic stream. The stream MUST stay
 * alive while recording — the caller is responsible for stopping its tracks
 * after `stopAndUpload`/`abort` resolves.
 */
export function startWalkthroughRecorder(args: {
  stream: MediaStream;
  recordingId: string;
}): WalkthroughRecorderHandle {
  const mimeType = pickMimeType();
  // 96 kbps Opus is the sweet spot for spoken voice — small files, no audible
  // artifacts. ~720 KB/min, so a 30 min walkthrough is ~22 MB (well under our
  // 100 MB upload cap).
  const recorder = new MediaRecorder(
    args.stream,
    mimeType
      ? { mimeType, audioBitsPerSecond: 96_000 }
      : { audioBitsPerSecond: 96_000 },
  );

  const chunks: Blob[] = [];
  let aborted = false;

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  // Start with a 1s timeslice so the browser flushes chunks frequently. This
  // caps memory growth on long recordings — the chunks live as separate
  // Blob references but the underlying bytes can be paged out.
  recorder.start(1000);

  function pause() {
    if (recorder.state === "recording") recorder.pause();
  }

  function resume() {
    if (recorder.state === "paused") recorder.resume();
  }

  function abort() {
    aborted = true;
    if (recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // ignore — recorder already stopped
      }
    }
  }

  async function stopAndUpload(): Promise<StopAndUploadResult> {
    // Wait for the final dataavailable + onstop before assembling the blob.
    const stopPromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    if (recorder.state !== "inactive") {
      recorder.stop();
    }
    await stopPromise;

    if (aborted) return { ok: false, reason: "Recording aborted." };

    const finalMime = recorder.mimeType || mimeType || "audio/webm";
    const bareMime = finalMime.split(";")[0].trim().toLowerCase();
    const blob = new Blob(chunks, { type: bareMime });
    if (blob.size === 0) {
      return { ok: false, reason: "No audio captured." };
    }

    // A server action that fails outright (offline, a 500) rejects instead of
    // returning ok: false. Inside the Stop transition that rejection would
    // reach the viewer's error boundary and close the whole viewer.
    let prep: Awaited<ReturnType<typeof createWalkthroughRecordingUploadUrlAction>>;
    try {
      prep = await createWalkthroughRecordingUploadUrlAction({
        recordingId: args.recordingId,
        mimeType: bareMime,
        sizeBytes: blob.size,
      });
    } catch {
      return { ok: false, reason: "Couldn't reach the server." };
    }
    if (!prep.ok) return { ok: false, reason: prep.reason };

    if (prep.uploadRequired) {
      if (!prep.uploadUrl) {
        return { ok: false, reason: "Upload authorization is unavailable." };
      }
      const uploadUrl = prep.uploadUrl;
      try {
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("PUT", uploadUrl, true);
          xhr.setRequestHeader("Content-Type", prep.mimeType || "application/octet-stream");
          xhr.onload = () =>
            xhr.status >= 200 && xhr.status < 300
              ? resolve()
              : reject(
                  new Error(
                    `Upload failed: ${xhr.status} ${xhr.statusText || ""}`.trim(),
                  ),
                );
          xhr.onerror = () => reject(new Error("Upload failed — check connection."));
          xhr.ontimeout = () => reject(new Error("Upload timed out."));
          xhr.send(blob);
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : "Upload failed.";
        return { ok: false, reason };
      }
    }

    let finalize: Awaited<ReturnType<typeof attachWalkthroughRecordingStoragePathAction>>;
    try {
      finalize = await attachWalkthroughRecordingStoragePathAction({
        recordingId: args.recordingId,
        storagePath: prep.storagePath,
      });
    } catch {
      return { ok: false, reason: "Couldn't reach the server." };
    }
    if (!finalize.ok) return { ok: false, reason: finalize.reason };

    return {
      ok: true,
      storagePath: prep.storagePath,
      sizeBytes: blob.size,
      mimeType: prep.mimeType,
    };
  }

  return { pause, resume, stopAndUpload, abort };
}
