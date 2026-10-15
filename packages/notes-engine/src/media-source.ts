import type { BlobSource } from "@blocksuite/affine/sync";

export type NotesMediaLoader = (sourceId: string, signal: AbortSignal) => Promise<Blob | null>;

export const NOTES_MEDIA_MAX_BYTES = 100 * 1024 * 1024;
const CACHE_MAX_BYTES = NOTES_MEDIA_MAX_BYTES * 2;
const CACHE_MAX_ENTRIES = 16;
const MAX_CONCURRENT_LOADS = 2;
const MEDIA_SOURCE_ID = /^walkthru-media:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEDIA_TYPES = new Set([
  "image/avif", "image/gif", "image/heic", "image/heif", "image/jpeg", "image/png", "image/webp",
  "video/mp4", "video/quicktime", "video/webm", "video/x-m4v",
  "audio/aac", "audio/mp4", "audio/mpeg", "audio/wav", "audio/webm", "audio/x-m4a",
]);

export function isNotesMediaSourceId(value: unknown): value is string {
  return typeof value === "string" && MEDIA_SOURCE_ID.test(value);
}

export function isNotesMediaMime(value: unknown): value is string {
  return typeof value === "string" && MEDIA_TYPES.has(value);
}

function validBlob(value: Blob): boolean {
  return value instanceof Blob && Number.isSafeInteger(value.size) && value.size > 0 && value.size <= NOTES_MEDIA_MAX_BYTES && isNotesMediaMime(value.type);
}

/** Native blocks resolve only stable app references through the host's scoped authorization. */
export class NotesMediaBlobSource implements BlobSource {
  readonly name = "walkthru-notes-media";
  readonly readonly = true;
  private loader?: NotesMediaLoader;
  private disposed = false;
  private cacheBytes = 0;
  private readonly cache = new Map<string, Blob>();
  private readonly pending = new Map<string, { controller: AbortController; promise: Promise<Blob | null> }>();
  private activeLoads = 0;
  private readonly waiting = new Set<() => void>();

  constructor(loader?: NotesMediaLoader) { this.loader = loader; }

  setLoader(loader?: NotesMediaLoader): void {
    if (this.disposed || this.loader === loader) return;
    this.loader = loader;
    // A new host may represent a different signed-in or share authority.
    for (const { controller } of this.pending.values()) controller.abort();
    this.pending.clear(); this.cache.clear(); this.cacheBytes = 0;
  }

  seed(sourceId: string, blob: Blob): boolean {
    if (this.disposed || !isNotesMediaSourceId(sourceId) || !validBlob(blob)) return false;
    this.cacheBlob(sourceId, blob);
    return true;
  }

  get(sourceId: string): Promise<Blob | null> {
    if (this.disposed || !isNotesMediaSourceId(sourceId)) return Promise.resolve(null);
    const cached = this.cache.get(sourceId);
    if (cached) {
      this.cache.delete(sourceId); this.cache.set(sourceId, cached);
      return Promise.resolve(cached);
    }
    const pending = this.pending.get(sourceId);
    if (pending) return pending.promise;
    const loader = this.loader;
    if (!loader) return Promise.resolve(null);
    const controller = new AbortController();
    const request = { controller, promise: Promise.resolve<Blob | null>(null) };
    request.promise = this.load(sourceId, loader, controller.signal).finally(() => {
      if (this.pending.get(sourceId) === request) this.pending.delete(sourceId);
    });
    this.pending.set(sourceId, request);
    return request.promise;
  }

  async set(_sourceId: string, _blob: Blob): Promise<string> {
    throw new Error("Upload Notes media through the authorized attachment button.");
  }

  async delete(_sourceId: string): Promise<void> {
    throw new Error("Removing a canvas object does not delete its stored media.");
  }

  list(): Promise<string[]> { return Promise.resolve([...this.cache.keys()]); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.loader = undefined;
    for (const { controller } of this.pending.values()) controller.abort();
    this.pending.clear(); this.cache.clear(); this.cacheBytes = 0;
  }

  private async reserve(signal: AbortSignal): Promise<boolean> {
    while (!signal.aborted && this.activeLoads >= MAX_CONCURRENT_LOADS) {
      await new Promise<void>(resolve => {
        const wake = () => { this.waiting.delete(wake); signal.removeEventListener("abort", wake); resolve(); };
        this.waiting.add(wake); signal.addEventListener("abort", wake, { once: true });
        if (signal.aborted) wake();
      });
    }
    if (signal.aborted) return false;
    this.activeLoads++;
    return true;
  }

  private async load(sourceId: string, loader: NotesMediaLoader, signal: AbortSignal): Promise<Blob | null> {
    if (!await this.reserve(signal)) return null;
    let stop: (() => void) | undefined;
    try {
      const aborted = new Promise<null>(resolve => {
        stop = () => resolve(null);
        signal.addEventListener("abort", stop, { once: true });
        if (signal.aborted) stop();
      });
      const blob = await Promise.race([Promise.resolve().then(() => signal.aborted ? null : loader(sourceId, signal)), aborted]);
      if (signal.aborted || this.disposed || loader !== this.loader || !blob) return null;
      if (!validBlob(blob)) throw new Error("Stored Notes media has an unsupported type or size.");
      this.cacheBlob(sourceId, blob);
      return blob;
    } finally {
      if (stop) signal.removeEventListener("abort", stop);
      this.activeLoads--;
      for (const wake of [...this.waiting]) wake();
    }
  }

  private cacheBlob(sourceId: string, blob: Blob): void {
    const previous = this.cache.get(sourceId);
    if (previous) { this.cacheBytes -= previous.size; this.cache.delete(sourceId); }
    this.cache.set(sourceId, blob); this.cacheBytes += blob.size;
    while (this.cache.size > CACHE_MAX_ENTRIES || this.cacheBytes > CACHE_MAX_BYTES) {
      const oldest = this.cache.entries().next().value;
      if (!oldest) break;
      this.cache.delete(oldest[0]); this.cacheBytes -= oldest[1].size;
    }
  }
}
