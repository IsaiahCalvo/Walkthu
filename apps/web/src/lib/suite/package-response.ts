import { streamWalkPackageZip, type WalkPackageZipInput } from "./walk-package-zip";
import { walkPackageFileName } from "./walk-package";
import { KVJOB_NODES_LEFT_OUT_HEADER } from "./kvjob-nodes-left-out";
import { KVJOB_PLANS_LEFT_OUT_HEADER } from "./kvjob-plans-left-out";
import { KVJOB_MARKS_LEFT_OUT_HEADER, KVJOB_REDACTIONS_HEADER } from "./kvjob-redactions";
import { KVJOB_COMMENTS_LEFT_OUT_HEADER } from "./kvjob-comments-left-out";
import { KVJOB_MEDIA_LEFT_OUT_HEADER } from "./kvjob-media-left-out";

/** A walk's job file, with what it had to leave out in its headers. */
export async function packageResponse(
  input: WalkPackageZipInput,
  headers: HeadersInit,
  { listRedactions = false, wholeCopy = false }: { listRedactions?: boolean; wholeCopy?: boolean } = {},
): Promise<Response> {
  const { stream, left, mediaLeftOut, toCut } = await streamWalkPackageZip({ ...input, listRedactions, wholeCopy });
  const fileName = walkPackageFileName(input.walk.name);
  const downloadHeaders = new Headers(headers);
  downloadHeaders.set("Content-Type", "application/zip");
  downloadHeaders.set("Content-Disposition",
    `attachment; filename="${fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  downloadHeaders.set("X-Content-Type-Options", "nosniff");
  if (mediaLeftOut) downloadHeaders.set(KVJOB_MEDIA_LEFT_OUT_HEADER, String(mediaLeftOut));
  if (left.plainNodes) downloadHeaders.set(KVJOB_NODES_LEFT_OUT_HEADER, String(left.plainNodes));
  if (left.covered) downloadHeaders.set(KVJOB_MARKS_LEFT_OUT_HEADER, String(left.covered));
  if (left.plans) downloadHeaders.set(KVJOB_PLANS_LEFT_OUT_HEADER, String(left.plans));
  if (input.comments) downloadHeaders.set(KVJOB_COMMENTS_LEFT_OUT_HEADER, String(input.comments));
  if (toCut) downloadHeaders.set(KVJOB_REDACTIONS_HEADER, String(toCut));
  return new Response(stream, { headers: downloadHeaders });
}
