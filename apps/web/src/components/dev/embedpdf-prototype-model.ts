export function getRenderCacheKey({
  documentId,
  pageIndex,
  rotation,
  scale,
  dpr,
  withAnnotations,
}: {
  documentId: string;
  pageIndex: number;
  rotation: number;
  scale: number;
  dpr: number;
  withAnnotations: boolean;
}) {
  return [
    documentId,
    pageIndex,
    rotation,
    Math.round(scale * 1000) / 1000,
    Math.round(dpr * 100) / 100,
    withAnnotations ? "ann" : "base",
  ].join(":");
}

export function getPreviewRenderScale(scale: number) {
  return Math.max(0.1, Math.min(0.9, Math.floor(scale * 10) / 10));
}

export function renderErrorPayload(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack ?? null,
    };
  }

  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    let json: string | null = null;
    try {
      json = JSON.stringify(record);
    } catch {
      json = null;
    }
    return {
      code: record.code ?? null,
      name: record.name ? String(record.name) : null,
      message: record.message ? String(record.message) : json ?? Object.prototype.toString.call(error),
      details: json,
    };
  }

  return {
    code: null,
    message: String(error),
  };
}

export function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function base64ToArrayBuffer(value: string) {
  const binary =
    typeof window === "undefined"
      ? Buffer.from(value, "base64").toString("binary")
      : window.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}
