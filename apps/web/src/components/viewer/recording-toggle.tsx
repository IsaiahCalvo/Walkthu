"use client";

import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useEffect, useRef, useState, useTransition } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import {
  endWalkthroughRecordingAction,
  pauseWalkthroughRecordingAction,
  resumeWalkthroughRecordingAction,
} from "@/app/actions/audio-actions";
import {
  sendRecordingStoppedNote,
  startWalkthroughRecorder,
  uploadWalkthroughRecording,
  type WalkthroughRecorderHandle,
} from "@/lib/walkthrough-audio";
import {
  flushPendingRecordings,
  keepPendingRecording,
  PENDING_RECORDINGS_RETRY_EVENT,
  pendingRecordingFileName,
  requestPendingRecordingsRetry,
  saveRecordingToDevice,
} from "@/lib/pending-recordings";
import {
  dropPendingRecordingCopy,
  holdPendingRecording,
} from "@/lib/pending-recordings-store";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { claimRecordingTab } from "@/lib/recording-tab-lock";
import {
  PENDING_RECORDING_UPLOADED_EVENT,
  type PendingRecordingUploadedDetail,
} from "@/lib/pending-recording-events";
import {
  displayedRecordingLevel,
  elapsedRecordingMs,
  optimisticCompletedRecording,
} from "./recording-toggle-model";
import { RecordingNote, RecordingToggleView } from "./recording-toggle-view";
import { RecordingDockControl } from "./recording-dock-control";
import { usePhoneDockStart } from "./phone-dock-store";
import { recordingRoom } from "@walkthrough/shared";
import { unreachableReason } from "@/lib/server-reach";
import { recordingBitsPerSecond } from "@/lib/recording-quality";
import { useDeviceRecording } from "./use-device-recording";
import { clearLiveTake, setLiveTake } from "./live-take-clock";
import { createPortal } from "react-dom";

// A server action that can't reach the server rejects. Inside a transition
// that rejection would reach the viewer's error boundary and close the
// viewer, so each lifecycle call turns it into a note instead.
const UNREACHABLE = {
  ok: false as const,
  get reason() {
    return unreachableReason();
  },
};

// The device acts on Start, Pause and Resume at once; the server hears about
// a pause or resume when it can (#571), with the time it was pressed.
type ServerStep = { kind: "pause" | "resume"; recordingId: string; at: string };

const KEPT_ON_DEVICE = "The recording is saved on this device.";
// With a connection it isn't the connection it waits for (#1066): the server
// didn't take it, and the Audio tab says why.
const keptOnDevice = () =>
  `${KEPT_ON_DEVICE} ${navigator.onLine === false ? "It uploads when the connection is back." : "The Audio tab shows when it uploads."}`;

const NEARLY_FULL =
  "This recording is almost as long as one file can hold. In about 10 minutes it saves by itself and a new one starts.";
const STARTED_NEXT = "The last recording was full, so it was saved and a new one started.";
// The mic went away mid-take: a headset ran flat, a cable came out, or the
// browser took back its permission. The clock must not run on over silence.
const MIC_CHANGED = "The microphone stopped, so that recording was saved and a new one started.";
const MIC_GONE =
  "The microphone stopped. The recording up to then is saved. Connect a microphone, then press Start.";

// A Start that answers this late has audio from well before the row's start,
// so Stop sends the device's own span with the end (Codex on PR 606).
const SLOW_START_MS = 500;
// Less than this caught before a refused Start is not worth keeping.
const MIN_KEPT_START_MS = 1_000;

type Props = {
  walkthroughId: string;
  activeRecordingId: string | null;
  activeRecordingPausedAt: string | null;
  onActiveRecordingChange: (recordingId: string | null) => void;
  onActiveRecordingPausedChange: (paused: boolean) => void;
  onRecordingCompleted?: (record: AudioRecordingRecord) => void;
};

export function RecordingToggle({
  walkthroughId,
  activeRecordingId,
  activeRecordingPausedAt,
  onActiveRecordingChange,
  onActiveRecordingPausedChange,
  onRecordingCompleted,
}: Props) {
  const dockStart = usePhoneDockStart(walkthroughId);
  const [error, setError] = useState<string | null>(null);
  const [errorTone, setErrorTone] = useState<"danger" | "info">("danger");
  const [micLevel, setMicLevel] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isPending, startTransition] = useTransition();
  // Live elapsed-time display ("MM:SS" / "H:MM:SS" for >=1h). Computed on a
  // 250ms tick from absolute timestamps so it stays accurate across pauses
  // even if the tab loses focus (setInterval throttling) or the tick is
  // briefly delayed.
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtMsRef = useRef<number | null>(null);
  const pausedAccumMsRef = useRef(0);
  const pauseStartedAtMsRef = useRef<number | null>(null);

  // Mic stream + analyzer + recorder are all kept alive for the duration of
  // a recording (start through stop). Pause does NOT close the stream — the
  // MediaRecorder pause/resume preserves the chunk timeline, and reopening
  // getUserMedia would prompt the user again on some browsers.
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  // Several devices on one walk (flag multi-device-recording).
  const deviceRecording = useDeviceRecording(
    walkthroughId,
    !isDeviceWalkthrough(walkthroughId),
  );
  const recorderRef = useRef<WalkthroughRecorderHandle | null>(null);
  // The row this tab's live recorder writes to, set with the recorder.
  const liveRecordingIdRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  // Captured at handleStart so the optimistic AudioRecordingRecord we hand
  // back to the viewer on Stop has the right `started_at` without us having
  // to round-trip the server. The DB row was inserted at this same moment
  // server-side; small clock drift is acceptable for the panel's display.
  const startedAtRef = useRef<string | null>(null);
  // Start couldn't reach the server, so this take has no row yet (#571). It
  // records on the device and gets its row when it uploads.
  const offlineTakeRef = useRef(false);
  const serverStepsRef = useRef<ServerStep[]>([]);
  // How long Start took to answer; see SLOW_START_MS.
  const startLagMsRef = useRef(0);
  const serverSyncRef = useRef<Promise<boolean> | null>(null);
  // The take this screen started. An open recording this screen did not
  // start is another screen's: this one has no mic on it, so its Pause and
  // Stop would cut that take short (#596). It shows as recording elsewhere.
  const [ownTakeId, setOwnTakeId] = useState<string | null>(null);
  // Held while this tab records, so another tab on this device can't start
  // a second take of the same walk (#597).
  const releaseTabRef = useRef<(() => void) | null>(null);
  function releaseTab() {
    releaseTabRef.current?.();
    releaseTabRef.current = null;
  }
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  // A take that fills one stored file (KAL-980) is saved, then the next starts.
  const [startNext, setStartNext] = useState(false);
  const onTakeRoomRef = useRef<(room: "nearly-full" | "full") => void>(() => {});
  const onMicGoneRef = useRef<() => void>(() => {});
  const micGoneRef = useRef(false);

  const elsewhere = activeRecordingId !== null && activeRecordingId !== ownTakeId;
  const isRecording = activeRecordingId !== null && !elsewhere;
  const isPaused = isRecording && activeRecordingPausedAt !== null;
  const displayedLevel = displayedRecordingLevel({ micLevel, isPaused });

  // Leaving mid-recording, or while the recording is still uploading, loses
  // the audio (a 29 s take was lost by closing the tab during "saving").
  // Ask first. Only this tab's own live recorder counts, not one restored
  // from the server.
  useEffect(() => {
    if (!isRecording && !isUploading) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!isUploading && recorderRef.current === null) return;
      event.preventDefault();
      // Older browsers still need a value here to show the prompt.
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isRecording, isUploading]);

  // Tick the elapsed-time display while recording. Updates 4×/second — fast
  // enough for an accurate `MM:SS` and easy on the React reconciler.
  useEffect(() => {
    if (!isRecording) return;

    let id = 0;
    function tick() {
      setElapsedMs(
        elapsedRecordingMs({
          startedAtMs: startedAtMsRef.current,
          pausedAccumMs: pausedAccumMsRef.current,
          pauseStartedAtMs: pauseStartedAtMsRef.current,
          nowMs: Date.now(),
        }),
      );
    }

    id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [isRecording]);

  function teardownMic() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    micSourceRef.current = null;
    setMicLevel(0);
  }

  function pausedSoFarMs(): number {
    const openPause = pauseStartedAtMsRef.current;
    return pausedAccumMsRef.current + (openPause === null ? 0 : Date.now() - openPause);
  }

  /** The take's span from the press of Start, when Start was slow; else null. */
  function slowStartSpanMs(stoppedAtMs: number): number | null {
    const pressedAtMs = startedAtMsRef.current;
    if (pressedAtMs === null || startLagMsRef.current < SLOW_START_MS) return null;
    return Math.max(0, stoppedAtMs - pressedAtMs);
  }

  // Sends the pauses and resumes the server hasn't heard yet, in order.
  // Resolves false when the connection is still down; they wait for it.
  function syncServerSteps(): Promise<boolean> {
    if (serverSyncRef.current) return serverSyncRef.current;
    const run = (async () => {
      const steps = serverStepsRef.current;
      while (steps.length > 0) {
        const step = steps[0]!;
        const send =
          step.kind === "pause" ? pauseWalkthroughRecordingAction : resumeWalkthroughRecordingAction;
        const result = await send({ recordingId: step.recordingId, at: step.at }).catch(() => null);
        if (!result) {
          setErrorTone("info");
          setError(
            step.kind === "pause"
              ? "Paused on this device. The server catches up when the connection is back."
              : "Recording on this device. The server catches up when the connection is back.",
          );
          return false;
        }
        steps.shift();
        if (!result.ok) {
          setErrorTone("danger");
          setError(result.reason);
        }
      }
      return true;
    })().finally(() => {
      serverSyncRef.current = null;
    });
    serverSyncRef.current = run;
    return run;
  }

  function tellServer(step: ServerStep) {
    // A take with no row yet has nothing on the server to change.
    if (offlineTakeRef.current) return;
    serverStepsRef.current.push(step);
    void syncServerSteps();
  }

  // Once a take kept on this device uploads, its "saved on this device" note
  // is out of date (#598).
  const keptTakeIdRef = useRef<string | null>(null);
  useEffect(() => {
    function onUploaded(event: Event) {
      const id = (event as CustomEvent<PendingRecordingUploadedDetail>).detail?.recordingId;
      if (!id || id !== keptTakeIdRef.current) return;
      keptTakeIdRef.current = null;
      setError((current) => (current?.startsWith(KEPT_ON_DEVICE) ? null : current));
    }
    window.addEventListener(PENDING_RECORDING_UPLOADED_EVENT, onUploaded);
    return () => window.removeEventListener(PENDING_RECORDING_UPLOADED_EVENT, onUploaded);
  }, []);

  // A crash leaves its take open on the server, so this screen first shows it
  // as another screen's. Once this device has saved that take it is over:
  // Start comes back without a press on End it (KAL-1005).
  const clearSavedTakeRef = useRef<(recordingId: string) => void>(() => {});
  useEffect(() => {
    clearSavedTakeRef.current = (recordingId) => {
      if (!elsewhere || recordingId !== activeRecordingId) return;
      onActiveRecordingChange(null);
      onActiveRecordingPausedChange(false);
    };
  });
  useEffect(() => {
    function onUploaded(event: Event) {
      const id = (event as CustomEvent<PendingRecordingUploadedDetail>).detail?.recordingId;
      if (id) clearSavedTakeRef.current(id);
    }
    window.addEventListener(PENDING_RECORDING_UPLOADED_EVENT, onUploaded);
    return () => window.removeEventListener(PENDING_RECORDING_UPLOADED_EVENT, onUploaded);
  }, []);

  const syncServerStepsRef = useRef(syncServerSteps);
  useEffect(() => {
    syncServerStepsRef.current = syncServerSteps;
  });
  useEffect(() => {
    const retry = () => void syncServerStepsRef.current();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  // KAL-820: a recording ends when its tab closes (or the viewer goes away
  // mid-take). Send the server a last "stopped" note, which a beacon can do
  // while the page is going, and keep the audio so far on this device; it
  // uploads the next time this walkthrough opens. Saving is best effort: a
  // closing tab may be gone before the copy is written.
  const walkthroughIdRef = useRef(walkthroughId);
  useEffect(() => {
    walkthroughIdRef.current = walkthroughId;
  }, [walkthroughId]);
  useEffect(() => {
    function endLiveRecordingOnLeave() {
      const handle = recorderRef.current;
      const recordingId = liveRecordingIdRef.current;
      if (!handle || !recordingId) return;
      recorderRef.current = null;
      clearLiveTake(recordingId);
      const walkthrough = walkthroughIdRef.current;
      const endedAt = new Date().toISOString();
      const offlineTake = offlineTakeRef.current;
      offlineTakeRef.current = false;
      if (!offlineTake) sendRecordingStoppedNote(walkthrough, recordingId);
      const captured = handle.snapshot();
      if (captured) {
        void keepPendingRecording({
          recordingId,
          walkthroughId: walkthrough,
          blob: captured.blob,
          mimeType: captured.mimeType,
          startedAt: startedAtRef.current,
          endedAt,
          // The note may not get out; ending again later is harmless.
          needsEnd: !offlineTake,
          create: offlineTake ? { pausedDurationMs: pausedSoFarMs() } : null,
          pausedDurationMs: offlineTake ? null : pausedSoFarMs(),
          spanMs: offlineTake ? null : slowStartSpanMs(Date.parse(endedAt)),
          durationMs: null,
        }).catch(() => false);
      }
      try {
        handle.abort();
      } catch {
        // ignore
      }
    }
    window.addEventListener("pagehide", endLiveRecordingOnLeave);
    return () => {
      window.removeEventListener("pagehide", endLiveRecordingOnLeave);
      endLiveRecordingOnLeave();
      teardownMic();
      releaseTabRef.current?.();
      releaseTabRef.current = null;
    };
  }, []);

  // KAL-684: recordings kept on this device after a Stop that couldn't
  // upload go up when the walkthrough opens and whenever the connection
  // comes back. Each one that lands joins the Audio panel at once.
  const onRecordingCompletedRef = useRef(onRecordingCompleted);
  useEffect(() => {
    onRecordingCompletedRef.current = onRecordingCompleted;
  }, [onRecordingCompleted]);
  useEffect(() => {
    if (isDeviceWalkthrough(walkthroughId)) return;
    let cancelled = false;
    const flush = () => {
      void flushPendingRecordings(walkthroughId)
        .catch(() => [])
        .then((uploaded) => {
        if (cancelled) return;
        for (const item of uploaded) {
          if (!item.startedAt) continue;
          onRecordingCompletedRef.current?.(
            optimisticCompletedRecording({
              id: item.recordingId,
              storagePath: item.storagePath,
              startedAt: item.startedAt,
              endedAt: item.endedAt,
              durationMs: item.durationMs,
            }),
          );
        }
      });
    };
    flush();
    window.addEventListener("online", flush);
    window.addEventListener(PENDING_RECORDINGS_RETRY_EVENT, flush);
    return () => {
      cancelled = true;
      window.removeEventListener("online", flush);
      window.removeEventListener(PENDING_RECORDINGS_RETRY_EVENT, flush);
    };
  }, [walkthroughId]);

  // Open mic + start the analyzer rAF loop. Returns the live stream so the
  // caller can attach a MediaRecorder to it. Resolves null if permission
  // was denied or no audio device is available.
  async function openMicStream(): Promise<MediaStream | null> {
    if (streamRef.current) return streamRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      // Fires only when the mic goes away by itself, not on our own stop().
      for (const track of stream.getTracks()) {
        track.onended = () => {
          if (streamRef.current === stream) onMicGoneRef.current();
        };
      }
      const context = new AudioContext();
      audioContextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      micSourceRef.current = source;
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      function tick() {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const sample of data) {
          const centered = (sample - 128) / 128;
          sum += centered * centered;
        }
        const rms = Math.sqrt(sum / data.length);
        setMicLevel(Math.min(1, rms * 5));
        rafRef.current = requestAnimationFrame(tick);
      }
      tick();
      return stream;
    } catch {
      return null;
    }
  }

  function handleStart() {
    // A PDF opened with no account has nowhere to keep a recording.
    if (isDeviceWalkthrough(walkthroughId)) {
      askForAccount("recording");
      return;
    }
    setError(null);
    setErrorTone("danger");
    startTransition(async () => {
      const release = await claimRecordingTab(walkthroughId);
      if (!release) {
        setError("This walk is already recording in another tab. Stop it there first.");
        return;
      }
      releaseTabRef.current = release;
      // Open the mic FIRST — if the user denies permission we don't want a
      // dangling DB row marked active with no audio source.
      const stream = await openMicStream();
      const afterMicGone = micGoneRef.current;
      micGoneRef.current = false;
      if (!stream) {
        releaseTab();
        setErrorTone("danger");
        setError(
          afterMicGone
            ? MIC_GONE
            : "Microphone access blocked. Allow it in your browser settings to record.",
        );
        return;
      }
      if (afterMicGone) {
        setErrorTone("info");
        setError(MIC_CHANGED);
      }

      // Record from the press, not from the server's answer (#604): a slow
      // Start left the first seconds of the walk out. The take's id comes
      // with the answer; the id made here only names a take with no row
      // yet. Chunks wait until the device copy is ready.
      const pressedAtMs = Date.now();
      const deviceTakeId = crypto.randomUUID();
      const earlyChunks: Array<[Blob, number]> = [];
      let passChunk: ((chunk: Blob, seq: number) => void) | null = null;
      let recorder: WalkthroughRecorderHandle | null = null;
      const bitsPerSecond = recordingBitsPerSecond();
      let takeBytes = 0;
      let takeRoom: ReturnType<typeof recordingRoom> = "ok";
      try {
        recorder = startWalkthroughRecorder({
          stream,
          recordingId: deviceTakeId,
          onChunk: (chunk, seq) => {
            if (passChunk) passChunk(chunk, seq);
            else earlyChunks.push([chunk, seq]);
            takeBytes += chunk.size;
            const room = recordingRoom(takeBytes, bitsPerSecond);
            if (room === takeRoom || room === "ok") return;
            // Stop's own last chunk comes after the recorder is let go.
            if (recorderRef.current === null || recorderRef.current !== recorder) return;
            takeRoom = room;
            onTakeRoomRef.current(room);
          },
        });
      } catch (e) {
        // MediaRecorder unsupported (very old browser) — keep the lifecycle
        // working anyway so the user gets the visual indicator and
        // session-tracking. We just won't have audio bytes.
        console.warn("[recording-toggle] MediaRecorder unavailable", e);
      }
      // Codex on PR 606: a refused Start threw away the seconds the mic had
      // caught. They are kept as a take that didn't upload, with Save to
      // device in the Audio tab, or saved to downloads if the device can't
      // keep them. A second or less is let go.
      const keepCaught = async (reason: string): Promise<string> => {
        if (!recorder) return "";
        const caughtMs = Date.now() - pressedAtMs;
        const finished = await recorder.finish().catch(() => null);
        if (!finished?.ok || finished.blob.size === 0 || caughtMs < MIN_KEPT_START_MS) return "";
        const endedAt = new Date().toISOString();
        const kept = await keepPendingRecording({
          recordingId: deviceTakeId,
          walkthroughId,
          blob: finished.blob,
          mimeType: finished.mimeType,
          startedAt: new Date(pressedAtMs).toISOString(),
          endedAt,
          needsEnd: false,
          create: { pausedDurationMs: 0 },
          pausedDurationMs: null,
          durationMs: null,
          refusedReason: reason,
        }).catch(() => false);
        if (kept) return " What the mic caught is kept in the Audio tab.";
        const saved = saveRecordingToDevice(
          finished.blob,
          pendingRecordingFileName({ endedAt, mimeType: finished.mimeType }),
        );
        return saved ? " What the mic caught was saved to your downloads." : "";
      };

      const started = await deviceRecording.start();
      // The server handed back a take that was already open: another screen
      // is recording it. A second mic here would race that take's upload and
      // could replace it (#597), so this screen shows it as recording
      // elsewhere instead.
      if (started.ok && started.existingStartedAt) {
        const caught = await keepCaught("This walk was already recording on another screen.");
        releaseTab();
        teardownMic();
        setErrorTone("info");
        setError(`This walk is already recording on another screen.${caught}`);
        onActiveRecordingChange(started.recordingId);
        onActiveRecordingPausedChange(activeRecordingPausedAt !== null);
        return;
      }
      // No connection: record on the device anyway (#571). The take gets
      // its row, already ended, when it uploads.
      const offline = !started.ok && started.offline === true;
      if (!started.ok && !offline) {
        const caught = await keepCaught(started.reason);
        setError(`${started.reason}${caught}`);
        releaseTab();
        teardownMic();
        return;
      }
      const result = started.ok ? started : { recordingId: deviceTakeId };
      startLagMsRef.current = Date.now() - pressedAtMs;
      offlineTakeRef.current = offline;
      serverStepsRef.current = [];
      if (offline) {
        setErrorTone("info");
        setError("No connection. Recording on this device. It uploads when the connection is back.");
      }

      // Back up offline takes as they record so a tab close or crash keeps
      // the saved audio. Multi-device takes are backed up too.
      const onChunk = await deviceRecording
        .beginTake({
          recordingId: result.recordingId,
          startedAt: new Date(pressedAtMs).toISOString(),
          mimeType: "audio/webm",
          context: audioContextRef.current,
          source: micSourceRef.current,
          offline,
        })
        .catch(() => undefined);
      for (const [chunk, seq] of earlyChunks) {
        try {
          onChunk?.(chunk, seq);
        } catch {
          // Keeping a copy is best effort; the take itself is in memory.
        }
      }
      earlyChunks.length = 0;
      passChunk = onChunk ?? (() => {});

      if (recorder) {
        recorderRef.current = recorder;
        liveRecordingIdRef.current = result.recordingId;
      }

      const nowMs = pressedAtMs;
      startedAtRef.current = new Date(nowMs).toISOString();
      startedAtMsRef.current = nowMs;
      pausedAccumMsRef.current = 0;
      pauseStartedAtMsRef.current = null;
      setLiveTake({
        walkthroughId,
        recordingId: result.recordingId,
        elapsedMs: () =>
          elapsedRecordingMs({
            startedAtMs: startedAtMsRef.current,
            pausedAccumMs: pausedAccumMsRef.current,
            pauseStartedAtMs: pauseStartedAtMsRef.current,
            nowMs: Date.now(),
          }),
      });
      setElapsedMs(0);
      setOwnTakeId(result.recordingId);
      onActiveRecordingChange(result.recordingId);
      onActiveRecordingPausedChange(false);
    });
  }

  function handlePause() {
    if (!activeRecordingId || elsewhere) return;
    setError(null);
    setErrorTone("danger");
    // The mic pauses at the press, online or not (#571).
    try {
      recorderRef.current?.pause();
    } catch {
      // ignore — recorder may have raced into stop
    }
    deviceRecording.pause();
    pauseStartedAtMsRef.current = Date.now();
    onActiveRecordingPausedChange(true);
    tellServer({ kind: "pause", recordingId: activeRecordingId, at: new Date().toISOString() });
  }

  function handleResume() {
    if (!activeRecordingId || elsewhere) return;
    setError(null);
    setErrorTone("danger");
    // The mic resumes at the press, online or not (#571).
    try {
      recorderRef.current?.resume();
    } catch {
      // ignore
    }
    deviceRecording.resume();
    if (pauseStartedAtMsRef.current !== null) {
      pausedAccumMsRef.current += Date.now() - pauseStartedAtMsRef.current;
      pauseStartedAtMsRef.current = null;
    }
    onActiveRecordingPausedChange(false);
    tellServer({ kind: "resume", recordingId: activeRecordingId, at: new Date().toISOString() });
  }

  function handleStop() {
    if (!activeRecordingId || elsewhere) return;
    setError(null);
    setErrorTone("danger");
    const completedRecordingId = activeRecordingId;
    clearLiveTake(completedRecordingId);
    const startedAt = startedAtRef.current;
    startedAtRef.current = null;
    // Stop capture at the press, not when the server answers (#573): a slow
    // connection kept the mic recording, and the take grew by seconds. The
    // button and clock go back to Start at once, outside the transition
    // (a transition's updates wait for the whole save to finish).
    const recHandle = recorderRef.current;
    recorderRef.current = null;
    const stoppedAtMs = Date.now();
    const stoppedAt = new Date(stoppedAtMs).toISOString();
    const offlineTake = offlineTakeRef.current;
    offlineTakeRef.current = false;
    const pausedDurationMs = pausedSoFarMs();
    const spanMs = slowStartSpanMs(stoppedAtMs);
    const finishing = recHandle
      ?.finish()
      .catch(() => ({ ok: false as const, reason: "The recorder stopped unexpectedly." }));
    if (recHandle) setIsUploading(true);
    setOwnTakeId(null);
    releaseTab();
    onActiveRecordingChange(null);
    onActiveRecordingPausedChange(false);
    startTransition(async () => {
      // The row ends at the press too, however long the server takes. Any
      // pause the server missed goes first, so the length comes out right.
      // A take with no row yet keeps it all on the device until it uploads.
      const ending = offlineTake
        ? Promise.resolve({ ok: false as const, reason: "There was no connection when it started." })
        : syncServerSteps().then(() => {
            // The end carries the device's paused total, so pauses the
            // server never heard need not follow it; sent after the end
            // they would only be refused (#571).
            serverStepsRef.current = serverStepsRef.current.filter(
              (step) => step.recordingId !== completedRecordingId,
            );
            return endWalkthroughRecordingAction({
              recordingId: completedRecordingId,
              endedAt: stoppedAt,
              ...(pausedDurationMs > 0 ? { pausedDurationMs } : {}),
              ...(spanMs ? { spanMs } : {}),
            }).catch(() => UNREACHABLE);
          });
      const finished = finishing ? await finishing : null;
      // The recorder has stopped: let go of the mic now, not after the upload.
      if (finished) teardownMic();
      // #623: the take goes in the outbox before any wait on the server, so
      // a reload or a closed tab during "Saving" keeps it; it uploads the next
      // time the walkthrough opens. This tab's outbox leaves it alone until
      // the save below is done, and the copy goes once the server has it.
      const keptBytes = recHandle && finished?.ok ? finished.blob.size : null;
      const releaseHold = keptBytes !== null ? holdPendingRecording(completedRecordingId) : null;
      const keptEarly =
        recHandle && finished?.ok
          ? await keepPendingRecording({
              recordingId: completedRecordingId,
              walkthroughId,
              blob: finished.blob,
              mimeType: finished.mimeType,
              startedAt,
              endedAt: stoppedAt,
              // Ending again after a save that did end it is harmless.
              needsEnd: !offlineTake,
              create: offlineTake ? { pausedDurationMs } : null,
              pausedDurationMs: offlineTake ? null : pausedDurationMs,
              spanMs: offlineTake ? null : spanMs,
              durationMs: null,
            })
          : false;
      let retryOutbox = false;
      const endResult = await ending;

      let storagePath: string | null = null;
      // Whether the audio is safe: uploaded, or waiting in the outbox.
      let audioSafe = false;
      if (recHandle && finished) {
        let keepReason: string | null = endResult.ok ? null : endResult.reason;
        if (finished.ok && endResult.ok) {
          const uploaded = await uploadWalkthroughRecording({
            recordingId: completedRecordingId,
            blob: finished.blob,
            mimeType: finished.mimeType,
          });
          if (uploaded.ok) {
            storagePath = uploaded.storagePath;
            audioSafe = true;
            if (keptEarly && keptBytes !== null) {
              await dropPendingRecordingCopy(completedRecordingId, undefined, {
                ifByteLength: keptBytes,
              });
            }
          }
          else keepReason = uploaded.reason;
        }
        if (finished.ok && keepReason !== null) {
          // KAL-684: never throw the audio away. Keep it on this device; it
          // uploads by itself once the server can be reached.
          const updated = await keepPendingRecording({
            recordingId: completedRecordingId,
            walkthroughId,
            blob: finished.blob,
            mimeType: finished.mimeType,
            startedAt,
            endedAt: stoppedAt,
            needsEnd: !offlineTake && !endResult.ok,
            create: offlineTake ? { pausedDurationMs } : null,
            pausedDurationMs: !offlineTake && !endResult.ok ? pausedDurationMs : null,
            spanMs: !offlineTake && !endResult.ok ? spanMs : null,
            durationMs: endResult.ok ? endResult.durationMs : null,
          });
          // The early copy is safe too: it only asks the outbox to end the
          // take again, which is harmless.
          const kept = updated || keptEarly;
          if (kept) {
            audioSafe = true;
            setErrorTone("info");
            keptTakeIdRef.current = completedRecordingId;
            setError(keptOnDevice());
            // The connection may be back already, or the upload landed and
            // only its reply was lost: try at once, so the take joins the
            // Audio tab without a reload (#598).
            retryOutbox = true;
          } else {
            const saved = saveRecordingToDevice(
              finished.blob,
              pendingRecordingFileName({ endedAt: stoppedAt, mimeType: finished.mimeType }),
            );
            setError(
              saved
                ? `The audio didn't upload, so it was saved to your downloads. ${keepReason}`
                : `The audio didn't upload. ${keepReason}`,
            );
          }
        } else if (!finished.ok) {
          setError(`The audio didn't upload. ${finished.reason}`);
        }
        setIsUploading(false);
      } else if (!endResult.ok) {
        setError(endResult.reason);
      }
      releaseHold?.();
      if (retryOutbox) requestPendingRecordingsRetry();
      void deviceRecording.finishTake(completedRecordingId, audioSafe);

      teardownMic();
      startedAtMsRef.current = null;
      pausedAccumMsRef.current = 0;
      pauseStartedAtMsRef.current = null;
      setElapsedMs(0);

      // Hand the freshly-completed recording up to the viewer so the global
      // Audio panel sees it without a route refresh. Only emit when both the
      // DB end succeeded AND the audio bytes landed (storage_path filled),
      // otherwise the panel would try to fetch a signed URL for a row that
      // has none and surface an error.
      if (
        endResult.ok &&
        storagePath &&
        startedAt &&
        onRecordingCompleted
      ) {
        onRecordingCompleted(
          optimisticCompletedRecording({
            id: completedRecordingId,
            storagePath,
            startedAt,
            endedAt: new Date().toISOString(),
            durationMs: endResult.durationMs,
          }),
        );
      }
    });
  }

  useEffect(() => {
    onTakeRoomRef.current = (room) => {
      if (room === "full") {
        setStartNext(true);
        handleStop();
      } else {
        setErrorTone("info");
        setError(NEARLY_FULL);
      }
    };
    onMicGoneRef.current = () => {
      if (!isRecording || recorderRef.current === null) return;
      const wasPaused = isPaused;
      handleStop();
      if (wasPaused) {
        setError(MIC_GONE);
        return;
      }
      // Go on with whatever mic is left, so the walk is not lost.
      micGoneRef.current = true;
      setStartNext(true);
    };
  });
  // It can also go in the moment between the press of Start and the take.
  useEffect(() => {
    if (isRecording && streamRef.current?.getTracks().some((track) => track.readyState === "ended")) {
      onMicGoneRef.current();
    }
  }, [isRecording]);
  useEffect(() => {
    if (!startNext || isPending || activeRecordingId !== null) return;
    setStartNext(false);
    const problem = error;
    handleStart();
    setErrorTone(problem ? errorTone : "info");
    setError(problem ?? (micGoneRef.current ? null : STARTED_NEXT));
    // Runs once the full take is saved; the rest is read as it stands then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startNext, isPending, activeRecordingId]);

  // For a take whose screen died (a crash, a flat battery): ending it from
  // here is the way out, after saying what it costs.
  function handleEndElsewhere() {
    const recordingId = activeRecordingId;
    if (!recordingId || !elsewhere) return;
    void confirm({
      title: "End the recording on the other screen?",
      message:
        "Only do this if that screen stopped or was closed. Anything it records after now won't be part of the take.",
      confirmLabel: "End recording",
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      setError(null);
      setErrorTone("danger");
      startTransition(async () => {
        const result = await endWalkthroughRecordingAction({ recordingId }).catch(() => UNREACHABLE);
        if (!result.ok) {
          setError(result.reason);
          return;
        }
        onActiveRecordingChange(null);
        onActiveRecordingPausedChange(false);
      });
    });
  }

  // On a phone with the bottom dock, Recording stands in the dock's left
  // place (KAL-948): the one-row header has no room for it. It stays
  // mounted here either way, so a take never stops when the dock comes or
  // goes.
  if (dockStart) {
    return (
      <>
      {confirmDialog}
      {createPortal(
        <RecordingDockControl
          isRecording={isRecording}
          recordingElsewhere={elsewhere}
          onEndElsewhere={handleEndElsewhere}
          isPaused={isPaused}
          displayedLevel={displayedLevel}
          elapsedMs={elapsedMs}
          isPending={isPending}
          isUploading={isUploading}
          otherDevices={deviceRecording.otherDevices}
          ownDeviceLabel={deviceRecording.deviceLabel}
          onStart={handleStart}
          onPause={handlePause}
          onResume={handleResume}
          onStop={handleStop}
        />,
        dockStart,
      )}
      <RecordingNote error={error} errorTone={errorTone} onDismissError={() => setError(null)} />
      </>
    );
  }

  return (
    <>
    {confirmDialog}
    <RecordingToggleView
      isRecording={isRecording}
      recordingElsewhere={elsewhere}
      onEndElsewhere={handleEndElsewhere}
      isPaused={isPaused}
      displayedLevel={displayedLevel}
      elapsedMs={elapsedMs}
      isPending={isPending}
      isUploading={isUploading}
      otherDevices={deviceRecording.otherDevices}
      ownDeviceLabel={deviceRecording.deviceLabel}
      error={error}
      errorTone={errorTone}
      onStart={handleStart}
      onPause={handlePause}
      onResume={handleResume}
      onStop={handleStop}
      onDismissError={() => setError(null)}
    />
    </>
  );
}
