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
   * Stops the MediaRecorder and hands back the finished audio without
   * uploading it (KAL-684: the caller uploads, or keeps it on the device).
   */
  finish(): Promise<FinishedRecording>;
  /**
   * Throw away whatever was captured (called when something failed
   * server-side and we just want to free the OS mic). Does NOT upload.
   */
  abort(): void;
  /**
   * The audio captured so far, at once, with no waiting (KAL-820: a closing
   * tab has no time to wait for the recorder to stop). Null if none yet.
   */
  snapshot(): { blob: Blob; mimeType: string } | null;
};

export type StopAndUploadResult =
  | { ok: true; storagePath: string; sizeBytes: number; mimeType: string }
  | { ok: false; reason: string };

export type FinishedRecording =
  | { ok: true; blob: Blob; mimeType: string }
  | { ok: false; reason: string };

/**
 * `retryable` failures are the connection's fault (offline, a timeout, a
 * server error): the same upload can succeed later. The rest are refusals
 * that trying again won't change.
 */
export type UploadRecordingResult =
  | { ok: true; storagePath: string; sizeBytes: number; mimeType: string }
  | { ok: false; reason: string; retryable: boolean };

const UNREACHABLE = "Couldn't reach the server.";
export const DIFFERENT_COPY_ON_SERVER =
  "The walk already has a different copy of this recording. This one stays on this device; save it to keep it.";

/**
 * Uploads a finished walkthrough recording and records where it is stored.
 * Never throws. The recording's row must already be ended.
 */
export async function uploadWalkthroughRecording(args: {
  recordingId: string;
  blob: Blob;
  mimeType: string;
}): Promise<UploadRecordingResult> {
  const { blob } = args;
  const bareMime = args.mimeType.split(";")[0].trim().toLowerCase();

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
    return { ok: false, reason: UNREACHABLE, retryable: true };
  }
  if (!prep.ok) {
    // Already attached: an earlier try landed but its reply was lost (#598).
    // Only a copy of the same size is this one; a different take under the
    // same id must not cost the local bytes, so it stays on the device.
    if (prep.attachedStoragePath) {
      if (prep.attachedSizeBytes === blob.size) {
        return { ok: true, storagePath: prep.attachedStoragePath, sizeBytes: blob.size, mimeType: bareMime };
      }
      return { ok: false, reason: DIFFERENT_COPY_ON_SERVER, retryable: false };
    }
    return { ok: false, reason: prep.reason, retryable: false };
  }

  if (prep.uploadRequired) {
    if (!prep.uploadUrl) {
      return { ok: false, reason: "Upload authorization is unavailable.", retryable: true };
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
      // A fresh upload link is asked for on the next try, so any failed PUT
      // (a dropped connection, an expired link, a storage hiccup) can retry.
      return { ok: false, reason, retryable: true };
    }
  }

  let finalize: Awaited<ReturnType<typeof attachWalkthroughRecordingStoragePathAction>>;
  try {
    finalize = await attachWalkthroughRecordingStoragePathAction({
      recordingId: args.recordingId,
      storagePath: prep.storagePath,
    });
  } catch {
    return { ok: false, reason: UNREACHABLE, retryable: true };
  }
  if (!finalize.ok) {
    return { ok: false, reason: finalize.reason, retryable: finalize.retryable === true };
  }

  return {
    ok: true,
    storagePath: prep.storagePath,
    sizeBytes: blob.size,
    mimeType: prep.mimeType,
  };
}

/**
 * Tells the server a recording stopped, even while the page is closing.
 * sendBeacon outlives the page; keepalive fetch is the fallback.
 */
export function sendRecordingStoppedNote(walkthroughId: string, recordingId: string) {
  const url = `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/recordings/${encodeURIComponent(recordingId)}/end`;
  try {
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url)) return;
  } catch {
    // fall through
  }
  void fetch(url, { method: "POST", keepalive: true, credentials: "same-origin" }).catch(
    () => {},
  );
}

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
  /**
   * Each chunk as it arrives (about one a second), with its place in order.
   * Used to keep the audio on the device while it records, so a dead battery
   * or a crash doesn't lose the take (multi-device recording).
   */
  onChunk?: (chunk: Blob, seq: number) => void;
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
  let stopped = false;
  let stopping = false;
  let recorderError: string | null = null;
  let finishWaiters: Array<() => void> = [];

  const settleStopWaiters = () => {
    const waiters = finishWaiters;
    finishWaiters = [];
    for (const resolve of waiters) resolve();
  };

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
      try {
        args.onChunk?.(e.data, chunks.length - 1);
      } catch {
        // Keeping a copy is best effort; the take itself is in memory.
      }
    }
  };

  recorder.onstop = () => {
    stopped = true;
    stopping = false;
    settleStopWaiters();
  };

  recorder.onerror = (event) => {
    const err = (event as Event & { error?: { message?: string } }).error;
    recorderError =
      err && typeof err.message === "string" && err.message.trim()
        ? err.message.trim()
        : "The microphone stopped unexpectedly.";
    // Do not settle stop waiters on error alone: the MediaRecorder spec can
    // emit a final dataavailable + stop sequence after an error, so finish()
    // must wait for onstop (still bounded by its 5 s deadline).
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
    stopped = true;
    stopping = false;
    settleStopWaiters();
  }

  async function finish(): Promise<FinishedRecording> {
    // Track stop/error from Start (#625): if the mic already cut out and the
    // recorder is already inactive, return whatever audio was captured instead
    // of waiting forever for a stop event that already fired. Otherwise wait
    // for onstop (including any final dataavailable after an error) with a
    // bounded deadline so Stop can never hang indefinitely.
    if (!stopped && (stopping || recorder.state !== "inactive")) {
      const shouldCallStop = !stopping && recorder.state !== "inactive";
      stopping = true;
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          finishWaiters = finishWaiters.filter((waiter) => waiter !== done);
          resolve();
        };
        const timer = setTimeout(() => {
          stopping = false;
          done();
        }, 5_000);
        finishWaiters.push(done);
        if (shouldCallStop) {
          try {
            recorder.stop();
          } catch {
            stopping = false;
            done();
          }
        }
      });
    }

    if (aborted) return { ok: false, reason: "Recording aborted." };

    const finalMime = recorder.mimeType || mimeType || "audio/webm";
    const bareMime = finalMime.split(";")[0].trim().toLowerCase();
    const blob = new Blob(chunks, { type: bareMime });
    if (blob.size === 0) {
      return { ok: false, reason: recorderError ?? "No audio captured." };
    }
    return { ok: true, blob, mimeType: bareMime };
  }

  function snapshot(): { blob: Blob; mimeType: string } | null {
    // Chunks land every second, so the copy can miss the last second.
    if (aborted || chunks.length === 0) return null;
    const bareMime = (recorder.mimeType || mimeType || "audio/webm")
      .split(";")[0]
      .trim()
      .toLowerCase();
    return { blob: new Blob(chunks, { type: bareMime }), mimeType: bareMime };
  }

  async function stopAndUpload(): Promise<StopAndUploadResult> {
    const finished = await finish();
    if (!finished.ok) return finished;
    const uploaded = await uploadWalkthroughRecording({
      recordingId: args.recordingId,
      blob: finished.blob,
      mimeType: finished.mimeType,
    });
    if (!uploaded.ok) return { ok: false, reason: uploaded.reason };
    return uploaded;
  }

  return { pause, resume, stopAndUpload, finish, abort, snapshot };
}
