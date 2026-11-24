import AsyncStorage from "@react-native-async-storage/async-storage";
import type { RecordingLevelProfile } from "@walkthrough/shared";
import { createUuid } from "@/lib/ids";
import { mobileAppUrl } from "@/lib/env";

// The phone app's half of "record one walk on several devices" (Nightly flag
// multi-device-recording). Each recording keeps which device made it and how
// loud the voice was each second. The server needs the recording row first,
// so the trace waits on the phone until the audio has synced, then goes to
// the device-trace route. A trace the server can't take yet stays and goes
// again on the next sync.

export type RecordingTrace = {
  recordingId: string;
  walkthroughId: string;
  deviceId: string;
  deviceLabel: string;
  levelProfile: RecordingLevelProfile | null;
  keptAt: string;
};

type Storage = Pick<typeof AsyncStorage, "getItem" | "setItem">;

const DEVICE_ID_KEY = "walkthru:recording-device-id";
const TRACES_KEY = "walkthru:recording-traces";
const MAX_TRACES = 50;
/** A recording the server still can't find after this long is given up on. */
const GIVE_UP_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const SEND_TIMEOUT_MS = 15_000;

export function mobileDeviceLabel(platform: { os: string; isPad?: boolean }): string {
  if (platform.os === "ios") return platform.isPad ? "Walkthru app on iPad" : "Walkthru app on iPhone";
  if (platform.os === "android") return "Walkthru app on Android";
  return "Walkthru app";
}

/** This phone's own id for its recordings, made once and kept. */
export async function mobileRecordingDeviceId(storage: Storage = AsyncStorage): Promise<string> {
  const kept = await storage.getItem(DEVICE_ID_KEY).catch(() => null);
  if (kept) return kept;
  const id = `app-${createUuid()}`;
  await storage.setItem(DEVICE_ID_KEY, id).catch(() => undefined);
  return id;
}

async function readTraces(storage: Storage): Promise<RecordingTrace[]> {
  const raw = await storage.getItem(TRACES_KEY).catch(() => null);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value) ? (value as RecordingTrace[]) : [];
  } catch {
    return [];
  }
}

async function writeTraces(storage: Storage, traces: RecordingTrace[]) {
  await storage.setItem(TRACES_KEY, JSON.stringify(traces.slice(-MAX_TRACES)));
}

export async function keepRecordingTrace(
  trace: RecordingTrace,
  storage: Storage = AsyncStorage,
): Promise<void> {
  const traces = await readTraces(storage);
  await writeTraces(storage, [
    ...traces.filter((kept) => kept.recordingId !== trace.recordingId),
    trace,
  ]);
}

export async function listRecordingTraces(storage: Storage = AsyncStorage) {
  return readTraces(storage);
}

type SendOutcome = "sent" | "keep" | "drop";

async function sendTrace(
  trace: RecordingTrace,
  input: { accessToken: string; appUrl: string; fetchImpl: typeof fetch; now: number },
): Promise<SendOutcome> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  let status: number;
  try {
    const response = await input.fetchImpl(
      `${input.appUrl}/api/walkthroughs/${encodeURIComponent(trace.walkthroughId)}/recordings/${encodeURIComponent(trace.recordingId)}/device-trace`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${input.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          deviceId: trace.deviceId,
          deviceLabel: trace.deviceLabel,
          pauseSpans: [],
          levelProfile: trace.levelProfile,
        }),
        signal: controller.signal,
      },
    );
    status = response.status;
  } catch {
    return "keep";
  } finally {
    clearTimeout(timeout);
  }
  if (status >= 200 && status < 300) return "sent";
  // The trace itself is bad: sending it again won't help.
  if (status === 400) return "drop";
  if (status === 404) {
    const age = input.now - Date.parse(trace.keptAt);
    return Number.isFinite(age) && age > GIVE_UP_AFTER_MS ? "drop" : "keep";
  }
  return "keep";
}

/**
 * Sends the kept traces whose audio has reached the server. `isUploaded`
 * says which recordings have; the rest wait for a later sync.
 */
export async function flushRecordingTraces(input: {
  accessToken: string;
  isUploaded: (recordingId: string) => Promise<boolean>;
  storage?: Storage;
  appUrl?: string;
  fetchImpl?: typeof fetch;
  now?: number;
}): Promise<{ sent: number; kept: number }> {
  const storage = input.storage ?? AsyncStorage;
  const traces = await readTraces(storage);
  if (traces.length === 0) return { sent: 0, kept: 0 };
  const appUrl = (input.appUrl ?? mobileAppUrl()).replace(/\/+$/, "");
  const fetchImpl = input.fetchImpl ?? fetch;
  const now = input.now ?? Date.now();
  const done = new Set<string>();
  let sent = 0;
  for (const trace of traces) {
    if (!(await input.isUploaded(trace.recordingId).catch(() => false))) continue;
    const outcome = await sendTrace(trace, { accessToken: input.accessToken, appUrl, fetchImpl, now });
    if (outcome === "keep") continue;
    done.add(trace.recordingId);
    if (outcome === "sent") sent += 1;
  }
  if (done.size > 0) {
    // Read again: a recording may have stopped while these were sending.
    const latest = await readTraces(storage);
    await writeTraces(
      storage,
      latest.filter((trace) => !done.has(trace.recordingId)),
    );
  }
  return { sent, kept: traces.length - done.size };
}
