"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RecordingPauseSpan } from "@walkthrough/shared";
import { startWalkthroughRecordingAction } from "@/app/actions/audio-actions";
import {
  listOtherDeviceRecordingsAction,
  saveRecordingDeviceTraceAction,
  startDeviceRecordingAction,
  type OtherDeviceRecording,
} from "@/app/actions/multi-device-recording-actions";
import { startLevelMeter, type LevelMeter } from "@/lib/level-meter";
import {
  keepPendingRecording,
  listPendingRecordings,
  requestPendingRecordingsRetry,
} from "@/lib/pending-recordings";
import {
  LIVE_TAKE_GRACE_MS,
  abandonedTakes,
  appendTakeChunk,
  dropChunkTake,
  listChunkTakes,
  readTakeAudio,
  saveChunkTake,
  type ChunkTake,
} from "@/lib/recording-chunk-store";
import { recordingDevice, type RecordingDevice } from "@/lib/recording-device";
import { claimRecordingTab, recordingTabBusy } from "@/lib/recording-tab-lock";
import { unreachableReason } from "@/lib/server-reach";
import { isWebFeatureOn } from "@/lib/release-channel";

// Offline takes are backed up as they record on both release channels.
// Device details, other devices' takes and server traces follow the
// multi-device-recording flag.

type StartResult =
  // `existingStartedAt`: the server handed back a take that was already
  // open, which another screen is recording (#597).
  | { ok: true; recordingId: string; existingStartedAt?: string }
  // `offline`: the server could not be reached at all (#571), so the take
  // can still record on the device.
  | { ok: false; reason: string; offline?: true };

type LiveTake = {
  recordingId: string;
  walkthroughId: string;
  startedAt: string;
  meter: LevelMeter | null;
  pauses: RecordingPauseSpan[];
  /** performance.now() at start; pause lengths come from this clock. */
  t0: number;
  pausedTotalMs: number;
  pauseStartedAt: number | null;
  mimeType: string;
  offline: boolean;
};

const UNREACHABLE = {
  ok: false as const,
  get reason() {
    return unreachableReason();
  },
  offline: true as const,
};

function takeRecord(take: LiveTake, updatedAt = Date.now()): ChunkTake {
  return {
    recordingId: take.recordingId,
    walkthroughId: take.walkthroughId,
    startedAt: take.startedAt,
    mimeType: take.mimeType,
    pauseSpans: take.pauses,
    levelProfile: take.meter ? { stepMs: 1000, levels: take.meter.levels() } : null,
    updatedAt,
    ...(take.offline ? { offline: true } : {}),
  };
}

async function sendTrace(take: ChunkTake): Promise<boolean> {
  if (take.pauseSpans.length === 0 && !take.levelProfile) return true;
  const result = await saveRecordingDeviceTraceAction({
    recordingId: take.recordingId,
    pauseSpans: take.pauseSpans,
    levelProfile: take.levelProfile,
  }).catch(() => UNREACHABLE);
  return result.ok;
}

/**
 * Puts takes a dead tab left on this device into the upload outbox: the
 * audio kept so far, ended at its last saved second. A copy the closing tab
 * already kept (KAL-820) is replaced only by a longer one.
 */
async function recoverAbandonedTakes(
  walkthroughId: string,
  takes: readonly ChunkTake[],
  multiDevice: boolean,
): Promise<void> {
  if (takes.length === 0) return;
  const pending = await listPendingRecordings(walkthroughId).catch(() => []);
  let moved = 0;
  for (const take of takes) {
    const audio = await readTakeAudio(take.recordingId);
    if (audio) {
      const existing = pending.find((item) => item.recordingId === take.recordingId);
      if (!existing || existing.blob.size < audio.size) {
        // A take started offline has no row to end: the outbox adds it,
        // already ended, with the pauses the device counted (#627).
        const pausedDurationMs = take.pauseSpans.reduce((sum, span) => sum + span.ms, 0);
        const kept = await keepPendingRecording({
          recordingId: take.recordingId,
          walkthroughId,
          blob: audio,
          mimeType: audio.type || take.mimeType,
          startedAt: take.startedAt,
          endedAt: new Date(take.updatedAt).toISOString(),
          needsEnd: !take.offline,
          create: take.offline ? { pausedDurationMs } : null,
          durationMs: null,
        }).catch(() => false);
        if (!kept) continue;
      }
      moved += 1;
    }
    const traced = !multiDevice || (await sendTrace(take));
    await dropChunkTake(take.recordingId);
    // Keep trace data for a later retry once the row exists.
    if (!traced) {
      await saveChunkTake(take);
    }
  }
  if (moved > 0) requestPendingRecordingsRetry();
}

export function useDeviceRecording(walkthroughId: string, enabledForWalk: boolean) {
  // The flag's local override and the device id live in localStorage. Read
  // once on the client; neither shows in the first render's markup, so the
  // server's render (which can't see them) still matches.
  const [enabled] = useState(
    () =>
      typeof window !== "undefined" &&
      enabledForWalk &&
      isWebFeatureOn("multi-device-recording"),
  );
  const [device] = useState<RecordingDevice | null>(() =>
    enabled ? recordingDevice() : null,
  );
  const [otherDevices, setOtherDevices] = useState<OtherDeviceRecording[]>([]);
  const takeRef = useRef<LiveTake | null>(null);

  const refreshOtherDevices = useCallback(async () => {
    if (!enabled || !device) return;
    const result = await listOtherDeviceRecordingsAction({
      walkthroughId,
      deviceId: device.id,
    }).catch(() => null);
    if (result?.ok) {
      const mine = takeRef.current?.recordingId;
      setOtherDevices(result.otherDevices.filter((other) => other.recordingId !== mine));
    }
  }, [enabled, device, walkthroughId]);

  // Ask who else is recording when the walk opens and whenever this tab
  // comes back to the front. No timer: nothing checks in every few seconds.
  useEffect(() => {
    if (!enabled) return;
    void refreshOtherDevices();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshOtherDevices();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refreshOtherDevices);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refreshOtherDevices);
    };
  }, [enabled, refreshOtherDevices]);

  // Takes a dead tab left behind go to the upload outbox on open.
  useEffect(() => {
    if (!enabledForWalk) return;
    let cancelled = false;
    let retry: number | undefined;

    const recover = async (allowRetry: boolean) => {
      const stored = await listChunkTakes(walkthroughId);
      if (cancelled) return;
      const liveRecordingId = takeRef.current?.recordingId ?? null;
      const takes = stored.filter((take) =>
        take.recordingId !== liveRecordingId && (enabled || take.offline),
      );
      if (takes.length === 0) return;
      // Every take holds its tab's lock. With no tab holding it, nobody is
      // recording these, so a reload brings its sound back at once and not
      // after the wait below.
      const busy = await recordingTabBusy(walkthroughId);
      if (cancelled) return;
      const abandoned =
        busy === false ? takes : abandonedTakes(takes, { liveRecordingId, now: Date.now() });
      if (allowRetry && abandoned.length < takes.length) {
        // A quick reopen can happen before the last chunk is old enough.
        retry = window.setTimeout(() => void recover(false), LIVE_TAKE_GRACE_MS + 1);
      }
      if (abandoned.length === 0) return;
      // Stable tabs share the recording lock, including while paused.
      const release = enabled ? undefined : await claimRecordingTab(walkthroughId);
      if (release === null) return;
      try {
        if (!cancelled) await recoverAbandonedTakes(walkthroughId, abandoned, enabled);
      } finally {
        release?.();
      }
    };

    // A quick reopen retries once on both paths (#913): a take is only
    // treated as abandoned once its last chunk is old enough, so a take
    // another tab is still recording stays fresh and is left alone.
    void recover(true);
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, [enabled, enabledForWalk, walkthroughId]);

  const start = useCallback(async (): Promise<StartResult> => {
    if (!enabled || !device) {
      return startWalkthroughRecordingAction({ walkthroughId }).catch(() => UNREACHABLE);
    }
    const result = await startDeviceRecordingAction({
      walkthroughId,
      deviceId: device.id,
      deviceLabel: device.label,
    }).catch(() => UNREACHABLE);
    if (result.ok) setOtherDevices(result.otherDevices);
    return result;
  }, [enabled, device, walkthroughId]);

  /** Begins keeping this take on the device. Returns the chunk handler. */
  const beginTake = useCallback(
    async (input: {
      recordingId: string;
      startedAt: string;
      mimeType: string;
      context: AudioContext | null;
      source: MediaStreamAudioSourceNode | null;
      /** Start couldn't reach the server: the take has no row yet. */
      offline?: boolean;
    }): Promise<((chunk: Blob, seq: number) => void) | undefined> => {
      if (!enabledForWalk || (!enabled && !input.offline)) return undefined;
      const take: LiveTake = {
        recordingId: input.recordingId,
        walkthroughId,
        startedAt: input.startedAt,
        meter: null,
        pauses: [],
        t0: performance.now(),
        pausedTotalMs: 0,
        pauseStartedAt: null,
        mimeType: input.mimeType,
        offline: input.offline === true,
      };
      takeRef.current = take;
      if (enabled && input.context && input.source) {
        take.meter = await startLevelMeter(input.context, input.source).catch(() => null);
      }
      await saveChunkTake(takeRecord(take));
      let saves = 0;
      return (chunk, seq) => {
        void appendTakeChunk({ recordingId: take.recordingId, seq, blob: chunk });
        // The trace rides along every ten seconds, so a dead device keeps
        // most of it too.
        saves += 1;
        if (saves % 10 === 0) void saveChunkTake(takeRecord(take));
      };
    },
    [enabled, enabledForWalk, walkthroughId],
  );

  const pause = useCallback(() => {
    const take = takeRef.current;
    if (!take || take.pauseStartedAt !== null) return;
    take.pauseStartedAt = performance.now();
    take.meter?.pause();
  }, []);

  const resume = useCallback(() => {
    const take = takeRef.current;
    if (!take || take.pauseStartedAt === null) return;
    const now = performance.now();
    const ms = now - take.pauseStartedAt;
    const offsetMs = take.pauseStartedAt - take.t0 - take.pausedTotalMs;
    take.pauses.push({ offsetMs: Math.max(0, Math.round(offsetMs)), ms: Math.round(ms) });
    take.pausedTotalMs += ms;
    take.pauseStartedAt = null;
    take.meter?.resume();
    void saveChunkTake(takeRecord(take));
  }, []);

  /**
   * Ends this device's take. `audioSafe` is true once the audio uploaded or
   * sits in the upload outbox; until then the chunks stay on the device.
   */
  const finishTake = useCallback(async (recordingId: string, audioSafe: boolean) => {
    const take = takeRef.current;
    if (!take || take.recordingId !== recordingId) return;
    takeRef.current = null;
    resume();
    take.meter?.stop();
    const record = takeRecord(take);
    const traced = !enabled || (await sendTrace(record));
    if (audioSafe) {
      await dropChunkTake(recordingId);
      if (!traced) await saveChunkTake(record);
    } else {
      await saveChunkTake(record);
    }
    void refreshOtherDevices();
  }, [enabled, refreshOtherDevices, resume]);

  return {
    enabled,
    otherDevices,
    start,
    beginTake,
    pause,
    resume,
    finishTake,
    refreshOtherDevices,
    deviceId: device?.id ?? null,
    deviceLabel: device?.label ?? null,
  };
}
