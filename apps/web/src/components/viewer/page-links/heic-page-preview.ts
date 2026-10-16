import type { PagePreview } from "./page-preview-session";

export const HEIC_PREVIEW_LIMITS = { bytes: 32 * 1024 * 1024, dimension: 8192, pixels: 16 * 1024 * 1024 } as const;
type Decoded = { width: number; height: number; data: Uint8ClampedArray };
type Frame = { width: number; height: number; decode(): Promise<Decoded> };
type Frames = Frame[] & { dispose(): void };
export type HeicPreviewCodec = { all(input: { buffer: Uint8Array }): Promise<Frames> };
const cancelled = () => new DOMException("Preview cancelled", "AbortError");
const checkAbort = (signal: AbortSignal) => { if (signal.aborted) throw cancelled(); };

async function codec(): Promise<HeicPreviewCodec> {
  // heic-decode 2.1's lazy all() exposes dimensions before RGBA allocation and
  // owns a non-enumerable dispose(); the older application shim omits both.
  return (await import("heic-decode")).default as unknown as HeicPreviewCodec;
}

async function boundedBytes(url: string, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("HEIC preview could not load");
  const declared = response.headers.get("content-length");
  if (declared !== null && Number(declared) > HEIC_PREVIEW_LIMITS.bytes) {
    await response.body?.cancel();
    throw new Error("HEIC preview file is too large");
  }
  if (!response.body) throw new Error("HEIC preview body unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      checkAbort(signal);
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > HEIC_PREVIEW_LIMITS.bytes) throw new Error("HEIC preview file is too large");
      chunks.push(value);
    }
    checkAbort(signal);
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Local decoding stays inside its session's two-job queue, including teardown. */
export async function heicPagePreview(url: string, pageIndex: number, thumbnail: boolean,
  signal: AbortSignal, loadCodec: () => Promise<HeicPreviewCodec> = codec): Promise<PagePreview> {
  if (pageIndex !== 0) throw new Error("HEIC preview page unavailable");
  checkAbort(signal);
  const bytes = await boundedBytes(url, signal);
  const brand = String.fromCharCode(...bytes.subarray(8, 12));
  if (bytes.length < 12 || !["mif1", "msf1", "heic", "heix", "hevc", "hevx"].includes(brand)) {
    throw new Error("Invalid HEIC preview file");
  }
  const decoder = await loadCodec();
  checkAbort(signal);
  const frames = await decoder.all({ buffer: bytes });
  let source: HTMLCanvasElement | undefined;
  let output: HTMLCanvasElement | undefined;
  try {
    checkAbort(signal);
    const frame = frames[0];
    if (!frame || frames.length > 32 || !Number.isSafeInteger(frame.width) || !Number.isSafeInteger(frame.height)
      || frame.width < 1 || frame.height < 1 || frame.width > HEIC_PREVIEW_LIMITS.dimension
      || frame.height > HEIC_PREVIEW_LIMITS.dimension || frame.width * frame.height > HEIC_PREVIEW_LIMITS.pixels) {
      throw new Error("HEIC preview dimensions exceed limits");
    }
    // The codec cannot cancel mid-decode. Keep its job and handles alive until
    // it settles; a cancelled result is never published or replaced by a third job.
    const decoded = await frame.decode();
    checkAbort(signal);
    if (decoded.width !== frame.width || decoded.height !== frame.height
      || decoded.data.length !== frame.width * frame.height * 4) throw new Error("Invalid HEIC preview pixels");
    source = document.createElement("canvas");
    output = document.createElement("canvas");
    source.width = frame.width; source.height = frame.height;
    const scale = Math.min(1, (thumbnail ? 180 : 1600) / Math.max(frame.width, frame.height));
    output.width = Math.max(1, Math.round(frame.width * scale));
    output.height = Math.max(1, Math.round(frame.height * scale));
    const sourceContext = source.getContext("2d");
    const outputContext = output.getContext("2d", { alpha: false });
    if (!sourceContext || !outputContext) throw new Error("Preview canvas unavailable");
    const pixels = sourceContext.createImageData(frame.width, frame.height);
    pixels.data.set(decoded.data);
    sourceContext.putImageData(pixels, 0, 0);
    outputContext.fillStyle = "white";
    outputContext.fillRect(0, 0, output.width, output.height);
    outputContext.drawImage(source, 0, 0, output.width, output.height);
    const src = output.toDataURL("image/jpeg", 0.88);
    checkAbort(signal);
    return { src, width: frame.width, height: frame.height };
  } finally {
    try { frames.dispose(); }
    finally {
      if (source) source.width = source.height = 0;
      if (output) output.width = output.height = 0;
    }
  }
}
