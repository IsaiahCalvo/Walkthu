// Saves the walk's tracker data while the walk is still going, so a crash, a low-memory kill
// or a flat phone battery loses a few seconds, not the walk. The file is the raw log
// (packages/shared tracker/protocol.ts): about 13 bytes a motion sample, added to every few
// seconds, never rewritten.
import * as LegacyFileSystem from "expo-file-system/legacy";
import { Directory, File } from "expo-file-system";
import { RAW_LOG_MAGIC, decodeRawLog, encodeMetaRecord, type DecodedRawLog } from "@walkthrough/shared";
import { ensureWalkthroughFolders } from "@/storage/walkthroughFiles";

export const TRACKER_LOG_EXT = ".wtlog";

/** Where the writer puts bytes. Each call adds to the end; nothing is ever rewritten. */
export type TrackerLogSink = { append(bytes: Uint8Array): Promise<void> };

export type TrackerLogWriterOptions = {
  /** save this often (default 5 s) */
  flushEveryMs?: number;
  /** save sooner once this much is waiting (default 256 KB) */
  flushAtBytes?: number;
  /** stop holding unsaved data past this (default 32 MB): a full disk must not become a full memory */
  maxWaitingBytes?: number;
  /**
   * For telling the tracker what is safely on disk. mark() is read at the moment a save takes
   * its data (the session's lastDataSeq); onSaved(mark) runs once that data is in the file.
   */
  mark?: () => number;
  onSaved?: (mark: number) => void;
};

export class TrackerLogWriter {
  private waiting: Uint8Array[] = [];
  private waitingBytes = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy: Promise<void> = Promise.resolve();
  private queued = false;
  savedBytes = 0;
  /** bytes thrown away because saving kept failing */
  lostBytes = 0;
  lastError: unknown = null;
  private opts: Required<Omit<TrackerLogWriterOptions, "mark" | "onSaved">> & Pick<TrackerLogWriterOptions, "mark" | "onSaved">;
  constructor(
    private sink: TrackerLogSink,
    meta: Record<string, unknown> = {},
    opts: TrackerLogWriterOptions = {},
  ) {
    this.opts = { flushEveryMs: 5000, flushAtBytes: 256 * 1024, maxWaitingBytes: 32 * 1024 * 1024, ...opts };
    this.push(RAW_LOG_MAGIC);
    this.push(encodeMetaRecord(meta));
    this.timer = setInterval(() => void this.flush(), this.opts.flushEveryMs);
  }
  /** Takes one raw-log record (TrackerSession's onRaw). Cheap: no copying, no file work. */
  push = (record: Uint8Array) => {
    if (this.waitingBytes + record.length > this.opts.maxWaitingBytes) {
      this.lostBytes += record.length;
      return;
    }
    this.waiting.push(record);
    this.waitingBytes += record.length;
    if (this.waitingBytes >= this.opts.flushAtBytes && !this.queued) void this.flush();
  };
  /** Adds everything waiting to the file. One write at a time, in order. Never rejects. */
  flush(): Promise<void> {
    this.queued = true;
    this.busy = this.busy.then(async () => {
      this.queued = false;
      if (!this.waitingBytes) return;
      const parts = this.waiting;
      const total = this.waitingBytes;
      const mark = this.opts.mark?.();
      this.waiting = [];
      this.waitingBytes = 0;
      const chunk = new Uint8Array(total);
      let o = 0;
      for (const p of parts) {
        chunk.set(p, o);
        o += p.length;
      }
      try {
        await this.sink.append(chunk);
        this.savedBytes += total;
        this.lastError = null;
        // only when nothing was thrown away: an acknowledgement lets the tracker delete its copy
        if (mark !== undefined && this.lostBytes === 0) this.opts.onSaved?.(mark);
      } catch (e) {
        // keep it, in order, for the next try
        this.lastError = e;
        this.waiting.unshift(chunk);
        this.waitingBytes += total;
      }
    });
    return this.busy;
  }
  /** true when everything handed over is in the file */
  get allSaved() {
    return this.waitingBytes === 0 && this.lostBytes === 0;
  }
  async close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.flush();
  }
}

/** A sink that adds to one file on the phone. */
export function fileSink(uri: string): TrackerLogSink {
  const file = new File(uri);
  return {
    append: async (bytes) => {
      if (!file.exists) file.create({ intermediates: true });
      await file.write(bytes, { append: true });
    },
  };
}

async function trackerFolder(walkthroughId: string) {
  const { absolute } = await ensureWalkthroughFolders(walkthroughId);
  const folder = absolute.root.replace(/\/?$/, "/") + "tracker/";
  await LegacyFileSystem.makeDirectoryAsync(folder, { intermediates: true });
  return folder;
}

/** Starts the walk's tracker file: walkthroughs/<id>/tracker/<time>.wtlog. */
export async function openTrackerLog(walkthroughId: string, deviceId: string, now = new Date(), opts?: TrackerLogWriterOptions) {
  const path = (await trackerFolder(walkthroughId)) + now.toISOString().replace(/[:.]/g, "-") + TRACKER_LOG_EXT;
  const writer = new TrackerLogWriter(fileSink(path), { version: 1, deviceId, walkthroughId, startedAt: now.toISOString() }, opts);
  return { path, writer };
}

/** The tracker files saved for a walk, oldest first. After a crash the last one is the walk that was cut short. */
export async function listTrackerLogs(walkthroughId: string): Promise<string[]> {
  const folder = new Directory(await trackerFolder(walkthroughId));
  return folder
    .list()
    .filter((f): f is File => f instanceof File && f.uri.endsWith(TRACKER_LOG_EXT))
    .map((f) => f.uri)
    .sort();
}

/**
 * Rebuilds a walk's tracker log from its file, cut-off tail and all. With keepSamples false it
 * only counts (cheap, for showing "N motion samples saved"); the full decode is heavy on a
 * long walk and belongs off the phone.
 */
export async function readTrackerLog(uri: string, opts: { keepSamples?: boolean } = {}): Promise<DecodedRawLog> {
  return decodeRawLog(await new File(uri).bytes(), opts);
}
