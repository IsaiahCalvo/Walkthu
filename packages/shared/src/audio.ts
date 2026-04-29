import type { AudioRange, EntityId } from "./types";

type BuildAudioRangeInput = {
  id?: EntityId;
  walkthroughId: EntityId;
  recordingId: EntityId;
  nodeId?: EntityId | null;
  mediaAssetId?: EntityId | null;
  startMs: number;
  endMs: number;
};

export function buildAudioRange(input: BuildAudioRangeInput): AudioRange {
  assertTimeline(input.startMs, input.endMs);

  return {
    id:
      input.id ??
      `${input.walkthroughId}:${input.recordingId}:${input.startMs}:${input.endMs}`,
    walkthroughId: input.walkthroughId,
    recordingId: input.recordingId,
    nodeId: input.nodeId ?? null,
    mediaAssetId: input.mediaAssetId ?? null,
    startMs: input.startMs,
    endMs: input.endMs,
    durationMs: input.endMs - input.startMs,
  };
}

type CaptureWindowInput = {
  capturedAtMs: number;
  recordingDurationMs: number;
  beforeMs: number;
  afterMs: number;
};

export function captureWindowForTimestamp(input: CaptureWindowInput) {
  if (input.capturedAtMs < 0) {
    throw new RangeError("capturedAtMs cannot be negative");
  }

  if (input.recordingDurationMs < 0) {
    throw new RangeError("recordingDurationMs cannot be negative");
  }

  const startMs = Math.max(0, input.capturedAtMs - input.beforeMs);
  const endMs = Math.min(
    input.recordingDurationMs,
    input.capturedAtMs + input.afterMs,
  );

  return {
    startMs,
    endMs,
    durationMs: endMs - startMs,
  };
}

function assertTimeline(startMs: number, endMs: number) {
  if (!Number.isInteger(startMs) || !Number.isInteger(endMs)) {
    throw new TypeError("Audio timestamps must be integer milliseconds");
  }

  if (startMs < 0 || endMs < 0) {
    throw new RangeError("Audio timestamps cannot be negative");
  }

  if (endMs <= startMs) {
    throw new RangeError("Audio ranges require endMs to be after startMs");
  }
}
