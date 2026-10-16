import { ARCHIVE_CAPS as C, ArchiveError, type ArchiveStore, type ArchiveKey } from "./session-archive-store";
import { archiveLines, type ArchiveDiagnostic } from "./session-archive-writer";

type FileSink = { write(value: Uint8Array): Promise<void>; close(): Promise<void>; abort(): Promise<void> };
export type ArchiveSaveEnvironment = {
  pickFile?: (suggestedName: string) => Promise<FileSink>;
  compress?: (stream: ReadableStream<Uint8Array>) => ReadableStream<Uint8Array>;
  download: (blob: Blob, filename: string) => void;
};
export function browserArchiveSaveEnvironment(): ArchiveSaveEnvironment {
  const browser = globalThis as unknown as { showSaveFilePicker?: (options: { suggestedName: string }) => Promise<{ createWritable(): Promise<FileSink> }> };
  return {
    pickFile: browser.showSaveFilePicker ? async suggestedName => (await browser.showSaveFilePicker!({ suggestedName })).createWritable() : undefined,
    compress: typeof CompressionStream !== "undefined" && typeof TransformStream !== "undefined" ? stream => stream.pipeThrough(new TransformStream<Uint8Array, BufferSource>({
      // Compression accepts ArrayBuffer-backed BufferSource; copy one bounded chunk.
      transform(chunk, controller) { controller.enqueue(new Uint8Array(chunk)); },
    })).pipeThrough(new CompressionStream("gzip")) : undefined,
    download(blob, filename) { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename;
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); },
  };
}
function byteStream(lines: AsyncGenerator<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({ async pull(controller) { try { const next = await lines.next();
    if (next.done) controller.close(); else controller.enqueue(encoder.encode(next.value));
  } catch (e) { controller.error(e); } }, async cancel() { await lines.return(undefined); } });
}
/** Bounded compressed collector when no native streaming file sink exists (including Safari). */
export async function collectArchive(stream: ReadableStream<Uint8Array>, cap: number, signal?: AbortSignal): Promise<Blob> {
  if (!Number.isSafeInteger(cap) || cap < 1 || cap > C.compressedExportBytes) throw new ArchiveError("capacity");
  if (signal?.aborted) throw new ArchiveError("interrupted");
  const reader = stream.getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  const parts: ArrayBuffer[] = []; let bytes = 0;
  let slab = new Uint8Array(Math.min(65536, cap)), used = 0;
  try { while (true) { const next = await reader.read(); if (signal?.aborted) throw new ArchiveError("interrupted"); if (next.done) break;
    bytes += next.value.byteLength; if (bytes > cap) throw new ArchiveError("capacity");
    let offset = 0;
    while (offset < next.value.length) {
      const take = Math.min(slab.length - used, next.value.length - offset);
      slab.set(next.value.subarray(offset, offset + take), used); used += take; offset += take;
      if (used === slab.length) { parts.push(slab.buffer); slab = new Uint8Array(Math.min(65536, cap)); used = 0; }
    }
  } if (used) parts.push(slab.slice(0, used).buffer);
  return new Blob(parts); } catch (e) { await reader.cancel().catch(() => {}); throw e; } finally { signal?.removeEventListener("abort", abort); reader.releaseLock(); }

}
export async function saveArchive(store: ArchiveStore | Promise<ArchiveStore>, key: ArchiveKey, env: ArchiveSaveEnvironment,
  beforeRead?: () => Promise<unknown>, signal?: AbortSignal, diagnostic?: ArchiveDiagnostic): Promise<void> {
  const filename = `walkthu-session-${key.sessionId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100)}.ndjson`;
  // File permission is requested directly in the caller's gesture, before any await.
  const current = () => { if (signal?.aborted) throw new ArchiveError("interrupted"); };
  current();
  const sinkPromise = env.pickFile?.(filename);
  const sink = sinkPromise ? await sinkPromise : undefined;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let abortRequested = false;
  const abort = () => { if (abortRequested) return; abortRequested = true;
    void reader?.cancel().catch(() => {}); void sink?.abort().catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    current(); await beforeRead?.(); current();
    const db = await store; current();
    const lines = archiveLines(db, key, signal, diagnostic);
    if (sink) {
      reader = byteStream(lines).getReader();
      while (true) { const next = await reader.read(); current(); if (next.done) break; await sink.write(next.value); current(); }
      current(); await sink.close(); current();
    } else {
      const source = byteStream(lines); const compressed = env.compress?.(source);
      const blob = await collectArchive(compressed ?? source, compressed ? C.compressedExportBytes : C.plainExportBytes, signal);
      current(); env.download(blob, filename + (compressed ? ".gz" : ""));
    }
  } catch (e) { abort(); throw e; }
  finally { signal?.removeEventListener("abort", abort); reader?.releaseLock(); }
}
