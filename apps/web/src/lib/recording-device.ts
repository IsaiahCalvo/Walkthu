import { deviceLabelFromUserAgent } from "@walkthrough/shared";

// Which device this browser is, for recording one walk on several devices at
// once (Nightly flag `multi-device-recording`). The id stays on the device, so
// a reload or a second tab on the same browser counts as the same device: one
// browser can only hold the microphone in one place usefully.
const DEVICE_ID_KEY = "walkthru:recording-device-id";

export type RecordingDevice = { id: string; label: string };

let memoryId: string | null = null;

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function recordingDevice(): RecordingDevice {
  let id: string | null = null;
  try {
    id = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = newId();
      window.localStorage.setItem(DEVICE_ID_KEY, id);
    }
  } catch {
    // Storage blocked (private mode): the id lasts for this page only.
    memoryId ??= newId();
    id = memoryId;
  }
  const label = deviceLabelFromUserAgent(
    navigator.userAgent,
    navigator.maxTouchPoints ?? 0,
  );
  return { id, label };
}
