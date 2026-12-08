const MAX_HEADER_PARSE_BYTES = 16 * 1024 * 1024;
const PLAYER_PROBE_TIMEOUT_MS = 2_000;

export function resolveRecordedDurationMs(input: {
  recorderDurationMs: number;
  measuredFileDurationMs: number | null;
}): number {
  if (
    typeof input.recorderDurationMs === "number" &&
    Number.isFinite(input.recorderDurationMs) &&
    input.recorderDurationMs > 0
  ) {
    return Math.max(0, Math.round(input.recorderDurationMs));
  }
  if (
    typeof input.measuredFileDurationMs === "number" &&
    Number.isFinite(input.measuredFileDurationMs) &&
    input.measuredFileDurationMs > 0
  ) {
    return Math.max(0, Math.round(input.measuredFileDurationMs));
  }
  return 0;
}

/**
 * Parses the ISO BMFF (MP4 / M4A) movie header (`moov` -> `mvhd`) duration
 * directly from file bytes. Returns milliseconds, or null if not found.
 */
export function parseMp4DurationMs(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const moov = findBox(view, 0, bytes.byteLength, "moov");
  if (!moov) return null;

  const mvhd = findBox(view, moov.dataStart, moov.end, "mvhd");
  if (!mvhd || mvhd.end - mvhd.dataStart < 20) return null;

  const version = view.getUint8(mvhd.dataStart);
  if (version === 0) {
    if (mvhd.end - mvhd.dataStart < 20) return null;
    const timescale = view.getUint32(mvhd.dataStart + 12, false);
    const duration = view.getUint32(mvhd.dataStart + 16, false);
    if (timescale <= 0 || duration === 0 || duration === 0xffffffff) {
      return null;
    }
    return Math.round((duration / timescale) * 1000);
  }
  if (version === 1) {
    if (mvhd.end - mvhd.dataStart < 32) return null;
    const timescale = view.getUint32(mvhd.dataStart + 20, false);
    const durationHigh = view.getUint32(mvhd.dataStart + 24, false);
    const durationLow = view.getUint32(mvhd.dataStart + 28, false);
    if (durationHigh === 0xffffffff && durationLow === 0xffffffff) {
      return null;
    }
    const duration = durationHigh * 2 ** 32 + durationLow;
    if (timescale <= 0 || duration <= 0 || !Number.isFinite(duration)) {
      return null;
    }
    return Math.round((duration / timescale) * 1000);
  }
  return null;
}

function findBox(
  view: DataView,
  start: number,
  limit: number,
  targetType: string,
): { dataStart: number; end: number } | null {
  let offset = start;
  while (offset + 8 <= limit) {
    const rawSize = view.getUint32(offset, false);
    const type =
      String.fromCharCode(
        view.getUint8(offset + 4),
        view.getUint8(offset + 5),
        view.getUint8(offset + 6),
        view.getUint8(offset + 7),
      );
    let headerSize = 8;
    let boxSize = rawSize;
    if (rawSize === 1) {
      if (offset + 16 > limit) return null;
      const hi = view.getUint32(offset + 8, false);
      const lo = view.getUint32(offset + 12, false);
      boxSize = hi * 2 ** 32 + lo;
      headerSize = 16;
    } else if (rawSize === 0) {
      boxSize = limit - offset;
    }
    if (boxSize < headerSize || offset + boxSize > limit) {
      return null;
    }
    const dataStart = offset + headerSize;
    const end = offset + boxSize;
    if (type === targetType) {
      return { dataStart, end };
    }
    offset = end;
  }
  return null;
}

async function probeDurationWithAudioPlayer(uri: string): Promise<number | null> {
  let player: {
    duration?: number;
    addListener: (
      event: "playbackStatusUpdate",
      listener: (status: { duration?: number; isLoaded?: boolean }) => void,
    ) => { remove: () => void };
    remove: () => void;
  } | null = null;
  try {
    const { createAudioPlayer } = await import("expo-audio");
    player = createAudioPlayer(uri);
    if (
      typeof player.duration === "number" &&
      Number.isFinite(player.duration) &&
      player.duration > 0
    ) {
      return Math.round(player.duration * 1000);
    }

    return await new Promise<number | null>((resolve) => {
      let settled = false;
      const finish = (ms: number | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        subscription?.remove();
        resolve(ms);
      };
      const timer = setTimeout(() => {
        const current = player?.duration ?? 0;
        finish(
          Number.isFinite(current) && current > 0
            ? Math.round(current * 1000)
            : null,
        );
      }, PLAYER_PROBE_TIMEOUT_MS);

      const subscription = player?.addListener("playbackStatusUpdate", (status) => {
        if (
          typeof status.duration === "number" &&
          Number.isFinite(status.duration) &&
          status.duration > 0
        ) {
          finish(Math.round(status.duration * 1000));
        } else if (status.isLoaded) {
          finish(null);
        }
      });
    });
  } catch {
    return null;
  } finally {
    try {
      player?.remove();
    } catch {
      // Ignore release errors during probe teardown.
    }
  }
}

async function probeDurationFromContainerBytes(uri: string): Promise<number | null> {
  try {
    const FileSystem = await import("expo-file-system/legacy");
    const info = await FileSystem.getInfoAsync(uri);
    if (
      !info.exists ||
      info.isDirectory ||
      info.size <= 0 ||
      info.size > MAX_HEADER_PARSE_BYTES
    ) {
      return null;
    }
    const response = await fetch(uri);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    return parseMp4DurationMs(new Uint8Array(buffer));
  } catch {
    return null;
  }
}

/**
 * Measures the actual duration of a recorded audio file on disk without
 * trusting wall-clock elapsed time. Used when the recorder reports 0 ms
 * (for example after an OS background audio interruption) or during crash
 * recovery of a provisional intent.
 */
export async function measureAudioFileDurationMs(
  uri: string,
): Promise<number | null> {
  const fromPlayer = await probeDurationWithAudioPlayer(uri);
  if (fromPlayer !== null && fromPlayer > 0) return fromPlayer;
  return probeDurationFromContainerBytes(uri);
}

/**
 * Whether an MP4 / M4A file was finished. The recorder writes the file's
 * index (`moov`) only when it stops, so a take cut off by the app being
 * killed has its sound (`mdat`) but no index, and nothing can play it
 * (FFmpeg: "moov atom not found"). Walkthu #939.
 *
 * - "finished": an MP4 that has its `moov` box.
 * - "unfinished": an MP4 (`ftyp` first) with no `moov` box.
 * - "unknown": not an MP4, or the boxes could not be read.
 */
export type Mp4Layout = "finished" | "unfinished" | "unknown";

const MAX_TOP_LEVEL_BOXES = 64;

export function mp4LayoutFromTopLevelTypes(types: readonly string[]): Mp4Layout {
  if (types[0] !== "ftyp") return "unknown";
  return types.includes("moov") ? "finished" : "unfinished";
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function base64Bytes(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const char of clean) {
    value = (value << 6) | BASE64.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index++] = (value >> bits) & 0xff;
    }
  }
  return out.subarray(0, index);
}

/**
 * Walks an MP4's top-level box headers (16 bytes read at each box) and
 * returns their types in order. Reads only headers, so a long take costs a
 * few small reads, never the whole file.
 */
export async function readMp4TopLevelTypes(
  uri: string,
  readBytes: (position: number, length: number) => Promise<Uint8Array>,
  fileSize: number,
): Promise<string[]> {
  const types: string[] = [];
  let offset = 0;
  while (offset + 8 <= fileSize && types.length < MAX_TOP_LEVEL_BOXES) {
    const head = await readBytes(offset, Math.min(16, fileSize - offset));
    if (head.byteLength < 8) break;
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const rawSize = view.getUint32(0, false);
    const type = String.fromCharCode(head[4], head[5], head[6], head[7]);
    types.push(type);
    let size = rawSize;
    if (rawSize === 1) {
      if (head.byteLength < 16) break;
      size = view.getUint32(8, false) * 2 ** 32 + view.getUint32(12, false);
    } else if (rawSize === 0) {
      break; // runs to the end of the file
    }
    if (size < 8) break;
    offset += size;
  }
  return types;
}

export async function inspectMp4Layout(uri: string): Promise<Mp4Layout> {
  try {
    const FileSystem = await import("expo-file-system/legacy");
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || info.isDirectory || !info.size || info.size < 8) {
      return "unknown";
    }
    const types = await readMp4TopLevelTypes(
      uri,
      async (position, length) =>
        base64Bytes(
          await FileSystem.readAsStringAsync(uri, {
            encoding: FileSystem.EncodingType.Base64,
            position,
            length,
          }),
        ),
      info.size,
    );
    return mp4LayoutFromTopLevelTypes(types);
  } catch {
    return "unknown";
  }
}
