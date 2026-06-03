const MAX_IMAGE_SRC_LENGTH = 2048;

export type TipTapContentSecurityResult =
  | { ok: true }
  | { ok: false; reason: string };

export function assertSafeTipTapContentJsonString(
  text: string,
): TipTapContentSecurityResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: true };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: true };
  }

  return assertSafeTipTapContent(parsed);
}

export function assertSafeTipTapContent(
  value: unknown,
): TipTapContentSecurityResult {
  const unsafeSrc = findUnsafeImageSrc(value);
  if (!unsafeSrc) return { ok: true };
  return {
    ok: false,
    reason:
      "Notes cannot store temporary, signed, data, or external image URLs.",
  };
}

function findUnsafeImageSrc(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = findUnsafeImageSrc(item);
      if (nested) return nested;
    }
    return null;
  }

  const node = value as Record<string, unknown>;
  if (node.type === "image") {
    const attrs = node.attrs;
    const src =
      attrs && typeof attrs === "object"
        ? (attrs as Record<string, unknown>).src
        : null;
    if (typeof src !== "string" || !isSafeStoredImageSrc(src)) {
      return typeof src === "string" ? src : "(missing)";
    }
  }

  return findUnsafeImageSrc(node.content);
}

function isSafeStoredImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_SRC_LENGTH) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("blob:") ||
    lower.startsWith("data:") ||
    lower.startsWith("javascript:") ||
    lower.includes("/storage/v1/object/sign/") ||
    lower.includes("/object/sign/")
  ) {
    return false;
  }

  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    return false;
  }

  return lower.startsWith("/api/");
}
