import "server-only";

import { loadWalkPackageInput } from "./walk-package-load";
import { streamWalkPackageZip } from "./walk-package-zip";
import { walkPackageFileName } from "./walk-package";
import { KVJOB_NODES_LEFT_OUT_HEADER } from "./kvjob-nodes-left-out";
import { KVJOB_PLANS_LEFT_OUT_HEADER } from "./kvjob-plans-left-out";
import { KVJOB_REDACTIONS_HEADER } from "./kvjob-redactions";
import { KVJOB_MEDIA_LEFT_OUT_HEADER } from "./kvjob-media-left-out";

export async function walkPackageResponse(
  supabase: Parameters<typeof loadWalkPackageInput>[0],
  walkthroughId: string,
  headers: HeadersInit,
  ownerId?: string,
  { listRedactions = false }: { listRedactions?: boolean } = {},
) {
  const input = await loadWalkPackageInput(supabase, walkthroughId, ownerId);
  if (!input) return null;

  const { stream, left, mediaLeftOut, toCut } = await streamWalkPackageZip({ ...input, listRedactions });
  const fileName = walkPackageFileName(input.walk.name);
  const downloadHeaders = new Headers(headers);
  downloadHeaders.set("Content-Type", "application/zip");
  downloadHeaders.set("Content-Disposition",
    `attachment; filename="${fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  downloadHeaders.set("X-Content-Type-Options", "nosniff");
  if (mediaLeftOut) downloadHeaders.set(KVJOB_MEDIA_LEFT_OUT_HEADER, String(mediaLeftOut));
  if (left.plainNodes) downloadHeaders.set(KVJOB_NODES_LEFT_OUT_HEADER, String(left.plainNodes));
  if (left.plans) downloadHeaders.set(KVJOB_PLANS_LEFT_OUT_HEADER, String(left.plans));
  if (toCut) downloadHeaders.set(KVJOB_REDACTIONS_HEADER, String(toCut));
  return new Response(stream, { headers: downloadHeaders });
}
