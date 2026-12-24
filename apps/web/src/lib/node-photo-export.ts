"use client";

// Node photos for the PDF and PowerPoint exports (Walkthu #844). The .kvjob
// already carries them; these two left them out. A photo is read with the
// person's own session (Storage checks they may see it), shrunk to a JPEG
// the size a printed page needs, and drawn under the Node's notes.

export type ExportNodePhoto = {
  /** JPEG bytes, already shrunk. */
  jpeg: Uint8Array;
  width: number;
  height: number;
};

export type NodePhotoExport = {
  photos: Map<string, ExportNodePhoto[]>;
  /** Photos a Node has that are not in the file, by Node id. */
  leftOut: Map<string, number>;
};

type MediaRow = { node_id: string | null; storage_path: string | null };

type QueryResult = PromiseLike<{ data: unknown; error: unknown }>;
type MediaQuery = {
  select(columns: string): MediaQuery;
  eq(column: string, value: string): MediaQuery;
  is(column: string, value: null): MediaQuery;
  in(column: string, values: string[]): MediaQuery;
  order(column: string, options: { ascending: boolean }): MediaQuery & QueryResult;
};
export type NodePhotoClient = {
  from(table: "media_assets"): MediaQuery;
  storage: {
    from(bucket: string): {
      download(path: string): PromiseLike<{ data: Blob | null; error: unknown }>;
    };
  };
};

export type NodePhotoDecode = (blob: Blob, storagePath: string) => Promise<ExportNodePhoto>;

const BUCKET = "walkthrough-assets";
export const NODE_PHOTO_LIMITS = {
  /** Every photo of a device is wanted; the limits below are the file's. */
  perNode: 200,
  total: 200,
  /** Over 300 dots an inch at the size a page or slide shows them. */
  maxPx: 1200,
  /**
   * Past this, the export goes on without the photos still loading. The PDF
   * has 60 s in all (pdf-export/limits.ts); the rest is the plan's.
   */
  maxMs: 30_000,
  concurrency: 4,
  /**
   * JPEG bytes in all. With the largest source PDF (40 MB) this stays under
   * the 80 MB an export may be.
   */
  maxBytes: 32 * 1024 * 1024,
} as const;
// When not all fit, every device gets this many before any device gets more.
const FAIR_SHARE = 4;
const JPEG_QUALITY = 0.8;
// Small enough that one batch's photos stay under PostgREST's row cap.
const ID_BATCH = 25;

/** Settles with null when `ms` runs out first; the late answer is ignored. */
function withinTime<T>(work: PromiseLike<T>, ms: number): Promise<T | null> {
  if (ms <= 0) return Promise.resolve(null);
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    Promise.resolve(work).then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(null); },
    );
  });
}

function isHeicPath(path: string) {
  return /\.(heic|heif)$/i.test(path);
}

/** Draws a photo into a white JPEG no larger than `maxPx` on its long side. */
export const decodeNodePhoto: NodePhotoDecode = async (blob, storagePath) => {
  let source: ImageBitmap | HTMLCanvasElement;
  if (isHeicPath(storagePath) || /image\/hei[cf]/i.test(blob.type)) {
    const { default: decode } = await import("heic-decode");
    const decoded = await decode({ buffer: new Uint8Array(await blob.arrayBuffer()) });
    const canvas = document.createElement("canvas");
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.putImageData(new ImageData(new Uint8ClampedArray(decoded.data), decoded.width, decoded.height), 0, 0);
    source = canvas;
  } else {
    source = await createImageBitmap(blob, { imageOrientation: "from-image" });
  }
  try {
    const scale = Math.min(1, NODE_PHOTO_LIMITS.maxPx / Math.max(source.width, source.height, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas is unavailable.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("Could not encode the photo."))), "image/jpeg", JPEG_QUALITY),
    );
    const result = { jpeg: new Uint8Array(await jpeg.arrayBuffer()), width: canvas.width, height: canvas.height };
    canvas.width = 0;
    canvas.height = 0;
    return result;
  } finally {
    if ("close" in source) source.close();
    else {
      source.width = 0;
      source.height = 0;
    }
  }
};

/**
 * The photos of these Nodes, oldest first, at most `perNode` each and
 * `total` in all. A photo that can't be read, or is still loading when time
 * is up, is counted in `leftOut` so the file can say so.
 */
export async function loadNodeExportPhotos({
  client,
  walkthroughId,
  nodeIds,
  signal,
  decode = decodeNodePhoto,
  limits = NODE_PHOTO_LIMITS,
  now = () => Date.now(),
}: {
  client: NodePhotoClient;
  walkthroughId: string;
  nodeIds: readonly string[];
  signal?: AbortSignal;
  decode?: NodePhotoDecode;
  limits?: { perNode: number; total: number; maxMs: number; concurrency: number; maxBytes?: number };
  now?: () => number;
}): Promise<NodePhotoExport> {
  const photos = new Map<string, ExportNodePhoto[]>();
  const leftOut = new Map<string, number>();
  const leaveOut = (id: string) => leftOut.set(id, (leftOut.get(id) ?? 0) + 1);
  const ids = [...new Set(nodeIds)];
  if (ids.length === 0) return { photos, leftOut };
  const started = now();

  const listed: { nodeId: string; path: string; slot: number }[] = [];
  const perNode = new Map<string, number>();
  for (let start = 0; start < ids.length; start += ID_BATCH) {
    if (signal?.aborted) throw signal.reason ?? new DOMException("Export canceled.", "AbortError");
    const { data, error } = await client
      .from("media_assets")
      .select("node_id,storage_path,captured_at_ms")
      .eq("walkthrough_id", walkthroughId)
      .eq("kind", "photo")
      .is("deleted_at", null)
      .in("node_id", ids.slice(start, start + ID_BATCH))
      .order("captured_at_ms", { ascending: true });
    if (error || !Array.isArray(data)) {
      // The rest of the file still goes out; the photos just aren't in it.
      for (const id of ids.slice(start, start + ID_BATCH)) leftOut.set(id, leftOut.get(id) ?? 0);
      continue;
    }
    for (const row of data as MediaRow[]) {
      if (!row.node_id || !row.storage_path) continue;
      const count = perNode.get(row.node_id) ?? 0;
      perNode.set(row.node_id, count + 1);
      if (count >= limits.perNode) leaveOut(row.node_id);
      else listed.push({ nodeId: row.node_id, path: row.storage_path, slot: count });
    }
  }
  listed.sort((a, b) => Math.floor(a.slot / FAIR_SHARE) - Math.floor(b.slot / FAIR_SHARE));
  const wanted = listed.slice(0, limits.total);
  for (const { nodeId } of listed.slice(limits.total)) leaveOut(nodeId);

  const loaded: (ExportNodePhoto | null)[] = new Array(wanted.length).fill(null);
  const maxBytes = limits.maxBytes ?? Number.POSITIVE_INFINITY;
  let bytes = 0;
  let next = 0;
  // A download or decode that never answers (a backend stall) must not hold
  // the export: each waits only for the time left (#844 review).
  const left = () => limits.maxMs - (now() - started);
  const worker = async () => {
    for (;;) {
      const index = next++;
      if (index >= wanted.length || signal?.aborted || left() <= 0 || bytes >= maxBytes) return;
      try {
        const downloadTime = left();
        const file = await withinTime(client.storage.from(BUCKET).download(wanted[index]!.path), downloadTime);
        if (!file || file.error || !file.data || signal?.aborted) continue;
        const decodeTime = left();
        const photo = await withinTime(decode(file.data, wanted[index]!.path), decodeTime);
        if (!photo || bytes + photo.jpeg.byteLength > maxBytes) continue;
        bytes += photo.jpeg.byteLength;
        loaded[index] = photo;
      } catch {
        // Left out and counted below.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limits.concurrency, wanted.length) }, worker));
  if (signal?.aborted) throw signal.reason ?? new DOMException("Export canceled.", "AbortError");

  wanted.forEach((entry, index) => {
    const photo = loaded[index];
    if (!photo) {
      leaveOut(entry.nodeId);
      return;
    }
    const list = photos.get(entry.nodeId) ?? [];
    list.push(photo);
    photos.set(entry.nodeId, list);
  });
  for (const [id, count] of leftOut) if (count === 0) leftOut.delete(id);
  return { photos, leftOut };
}
