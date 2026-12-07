import { finishLog, type TrackerLog } from "@walkthrough/shared";

export type SavedTrackerLog = {
  version: 1;
  deviceId: string;
  savedAt: string;
  /** Phone-clock round trips for lining the tracker's clock up with the walk's audio and photos. */
  timeSync: { token: number; sentMs: number; receivedMs: number }[];
  log: TrackerLog;
};

/** The whole log as one JSON value. Fine for short logs and tests; a real walk is saved as it goes (trackerLogFile.ts). */
export function trackerLogPayload(
  deviceId: string,
  log: TrackerLog,
  timeSync: SavedTrackerLog["timeSync"],
  now = new Date(),
): SavedTrackerLog {
  // Audio blocks stay out of the JSON; they get their own file once tracker audio is used.
  const finished = finishLog({ ...log, audio: [] });
  return { version: 1, deviceId, savedAt: now.toISOString(), timeSync: [...timeSync], log: finished };
}

export function trackerSavedText(motionSamples: number, allSaved: boolean) {
  return allSaved ? `Saved ${motionSamples} motion samples with this walk` : "Couldn't save all the tracker data on this device.";
}
