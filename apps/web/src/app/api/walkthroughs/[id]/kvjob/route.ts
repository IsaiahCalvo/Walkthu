import { getCurrentUser } from "@/lib/auth";
import { isWebFeatureOn } from "@/lib/release-channel";
import { walkPackageFileName } from "@/lib/suite/walk-package";
import { loadWalkPackageInput } from "@/lib/suite/walk-package-load";
import { KVJOB_MEDIA_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-media-left-out";
import { streamWalkPackageZip, type MediaLeftOut } from "@/lib/suite/walk-package-zip";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

const PRIVATE = { "Cache-Control": "private, no-store" };

/**
 * Send to Plot (KAL-616): the walk as a `.kvjob` job file Plot opens. Behind
 * the Nightly `suite` flag, as every suite part in Walkthru is. The file is
 * streamed as it is written, so a big job file is not one response body.
 */
export async function GET(_request: Request, ctx: { params: Params }): Promise<Response> {
  if (!isWebFeatureOn("suite")) return new Response("Not found", { status: 404, headers: PRIVATE });
  // A download must not save the sign-in page as a .kvjob file.
  if (!(await getCurrentUser())) {
    return new Response("Sign in to send this walk to Plot.", { status: 401, headers: PRIVATE });
  }
  const { id } = await ctx.params;
  const supabase = await createClient();
  let built: { stream: ReadableStream<Uint8Array>; name: string; mediaLeftOut: MediaLeftOut } | null = null;
  try {
    const input = await loadWalkPackageInput(supabase, id);
    if (input) {
      const zip = await streamWalkPackageZip(input);
      built = { stream: zip.stream, name: input.walk.name, mediaLeftOut: zip.mediaLeftOut };
    }
  } catch (error) {
    console.error("[kvjob] could not write the job file", { walkthroughId: id, error });
    return new Response("We couldn't make the job file. Try again.", { status: 500, headers: PRIVATE });
  }
  if (!built) return new Response("Walkthrough not found", { status: 404, headers: PRIVATE });
  const fileName = walkPackageFileName(built.name);
  return new Response(built.stream, {
    headers: {
      ...PRIVATE,
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "X-Content-Type-Options": "nosniff",
      // The menu warns on screen when photos or videos are left out (#607).
      ...(built.mediaLeftOut ? { [KVJOB_MEDIA_LEFT_OUT_HEADER]: String(built.mediaLeftOut) } : {}),
    },
  });
}
