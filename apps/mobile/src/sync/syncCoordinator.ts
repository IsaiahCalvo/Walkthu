import NetInfo from "@react-native-community/netinfo";
import { recoverMasterAudioCaptureIntents } from "@/features/capture/masterAudioCapture";
import {
  getNextOutboxReplay,
  initializeLocalDatabase,
} from "@/storage/localDatabase";
import { syncOutbox, type SyncOutboxResult } from "@/sync/syncQueue";

type NetworkState = {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
};

type SyncCoordinatorDependencies = {
  initialize: () => Promise<void>;
  recoverCaptures: (ownerId: string) => Promise<unknown>;
  sync: (ownerId: string) => Promise<SyncOutboxResult>;
  getNextReplay: (
    ownerId: string,
  ) => Promise<{ nextAttemptAt: string | null } | null>;
  subscribeNetwork: (listener: (state: NetworkState) => void) => () => void;
  now: () => number;
  setTimer: (callback: () => void, delayMs: number) => unknown;
  clearTimer: (timer: unknown) => void;
};

const ABORTED_RETRY_BASE_DELAY_MS = 2_000;
const ABORTED_RETRY_MAX_DELAY_MS = 30_000;

export function createSyncCoordinator(
  ownerId: string,
  deps: SyncCoordinatorDependencies,
) {
  let stopped = true;
  let connected = false;
  let receivedNetworkState = false;
  let abortedAttempts = 0;
  let timer: unknown = null;
  let activeRun: Promise<void> | null = null;
  let unsubscribe: () => void = () => undefined;
  let ready: Promise<unknown> = Promise.resolve();

  const clearScheduled = () => {
    if (timer === null) return;
    deps.clearTimer(timer);
    timer = null;
  };

  const schedule = (delayMs: number) => {
    clearScheduled();
    if (stopped || !connected) return;
    timer = deps.setTimer(() => {
      timer = null;
      trigger();
    }, Math.max(0, delayMs));
  };

  const scheduleNextReplay = async () => {
    if (stopped || !connected) return;
    const next = await deps.getNextReplay(ownerId);
    if (!next) return;
    const dueAt = next.nextAttemptAt
      ? Date.parse(next.nextAttemptAt)
      : deps.now();
    schedule(Number.isNaN(dueAt) ? 0 : dueAt - deps.now());
  };

  const trigger = () => {
    if (stopped || !connected || activeRun) return;
    clearScheduled();
    const work = (async (): Promise<SyncOutboxResult | null> => {
      await ready;
      if (stopped || !connected) return null;
      return deps.sync(ownerId);
    })();
    activeRun = work.then(
      async (result) => {
        activeRun = null;
        if (!result || stopped) return;
        if (result.outcome === "offline") {
          // Offline hot-loop guard: wait for a NetInfo reconnect edge before trying again.
          abortedAttempts = 0;
          connected = false;
          return;
        }
        if (result.outcome === "aborted") {
          // A transient session refresh / auth blip leaves the network up;
          // keep connected=true and retry with short capped backoff.
          abortedAttempts += 1;
          const retryDelayMs = Math.min(
            ABORTED_RETRY_BASE_DELAY_MS * 2 ** (abortedAttempts - 1),
            ABORTED_RETRY_MAX_DELAY_MS,
          );
          schedule(retryDelayMs);
          return;
        }
        abortedAttempts = 0;
        await scheduleNextReplay();
      },
      () => {
        activeRun = null;
        schedule(30_000);
      },
    );
  };

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      abortedAttempts = 0;
      ready = deps.initialize().then(() => deps.recoverCaptures(ownerId));
      unsubscribe = deps.subscribeNetwork((state) => {
        const wasConnected = connected;
        connected =
          state.isConnected === true && state.isInternetReachable !== false;
        const reconnect = connected && (!receivedNetworkState || !wasConnected);
        receivedNetworkState = true;
        if (!connected) {
          clearScheduled();
          return;
        }
        if (reconnect) {
          abortedAttempts = 0;
          trigger();
        }
      });
    },
    resume() {
      if (stopped || !connected) return;
      abortedAttempts = 0;
      trigger();
    },
    stop() {
      if (stopped) return;
      stopped = true;
      connected = false;
      abortedAttempts = 0;
      clearScheduled();
      unsubscribe();
      unsubscribe = () => undefined;
    },
  };
}

export function startSyncCoordinatorController(ownerId: string) {
  const coordinator = createSyncCoordinator(ownerId, {
    initialize: initializeLocalDatabase,
    recoverCaptures: recoverMasterAudioCaptureIntents,
    sync: syncOutbox,
    getNextReplay: getNextOutboxReplay,
    subscribeNetwork: (listener) => NetInfo.addEventListener(listener),
    now: Date.now,
    setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  });
  coordinator.start();
  return {
    stop: () => coordinator.stop(),
    resume: () => coordinator.resume(),
  };
}

export function startSyncCoordinator(ownerId: string) {
  const controller = startSyncCoordinatorController(ownerId);
  return () => controller.stop();
}
