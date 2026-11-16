import "server-only";

import { createHash } from "node:crypto";
import { jpegDimensions } from "@/lib/pdf-preview-validation";
import type { createClient } from "@/utils/supabase/server";

export const MAX_PDF_PREVIEW_BYTES = 300 * 1024;
export const MAX_PDF_PREVIEW_EDGE_PX = 1_280;

export async function validatePdfPreviewUpload(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  storagePath: string;
  expectedWidth: number;
  expectedHeight: number;
  cacheNonce: string;
}): Promise<
  | { ok: true; byteSize: number; sha256: string }
  | { ok: false; reason: string }
> {
  // Trust boundary: the Vercel Node runtime does not include a deterministic
  // PDF rasterizer, so this server can prove JPEG shape/size and actor-scoped
  // linkage, but not pixel provenance. The normal UI derives these bytes from
  // page 1 before upload; the residual authenticated-client risk is documented
  // in docs/pdf-first-page-preview-trust-boundary.md.
  const { data: blob, error } = await input.supabase.storage
    .from("walkthrough-assets")
    .download(
      input.storagePath,
      { cacheNonce: input.cacheNonce },
      { cache: "no-store" },
    );
  if (error || !blob) {
    return { ok: false, reason: "PDF preview was not found." };
  }
  const mimeType = blob.type.split(";")[0].trim().toLowerCase();
  if (
    mimeType !== "image/jpeg" ||
    blob.size < 4 ||
    blob.size > MAX_PDF_PREVIEW_BYTES
  ) {
    return { ok: false, reason: "PDF preview is invalid." };
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    return { ok: false, reason: "PDF preview is invalid." };
  }
  const dimensions = jpegDimensions(bytes);
  if (
    !dimensions ||
    dimensions.width !== input.expectedWidth ||
    dimensions.height !== input.expectedHeight ||
    Math.max(dimensions.width, dimensions.height) > MAX_PDF_PREVIEW_EDGE_PX
  ) {
    return { ok: false, reason: "PDF preview dimensions do not match." };
  }
  return {
    ok: true,
    byteSize: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
