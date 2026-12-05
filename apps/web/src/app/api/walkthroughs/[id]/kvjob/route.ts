import { getCurrentUser } from "@/lib/auth";
import { isWebFeatureOn } from "@/lib/release-channel";
import { walkPackageResponse } from "@/lib/suite/walk-package-response";
import { plotTransferClient, plotTransferHeaders } from "@/lib/suite/plot-transfer";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

const PRIVATE = { "Cache-Control": "private, no-store" };

export function OPTIONS(request: Request): Response {
  const headers = plotTransferHeaders(request);
  return headers && isWebFeatureOn("suite")
    ? new Response(null, { status: 204, headers })
    : new Response(null, { status: 404, headers: PRIVATE });
}

async function transferToPlot(request: Request, projectId: string, walkId: string) {
  const headers = plotTransferHeaders(request);
  if (!headers) return new Response(null, { status: 403, headers: PRIVATE });
  try {
    const answer = await plotTransferClient(request, projectId, walkId);
    if ("status" in answer) return new Response(null, { status: answer.status, headers });
    return (await walkPackageResponse(answer.db, walkId, headers)) ??
      new Response(null, { status: 404, headers });
  } catch (error) {
    console.error("[kvjob] Plot transfer failed", { walkthroughId: walkId, error });
    return new Response(null, { status: 500, headers });
  }
}

/**
 * Send to Plot (KAL-616): the walk as a `.kvjob` job file Plot opens. Behind
 * the Nightly `suite` flag, as every suite part in Walkthru is. The file is
 * streamed as it is written, so a big job file is not one response body.
 */
export async function GET(request: Request, ctx: { params: Params }): Promise<Response> {
  if (!isWebFeatureOn("suite")) return new Response("Not found", { status: 404, headers: PRIVATE });
  const plotProject = new URL(request.url).searchParams.get("plotProject");
  const { id } = await ctx.params;
  if (plotProject !== null) return transferToPlot(request, plotProject, id);
  // A download must not save the sign-in page as a .kvjob file.
  if (!(await getCurrentUser())) {
    return new Response("Sign in to send this walk to Plot.", { status: 401, headers: PRIVATE });
  }
  const supabase = await createClient();
  try {
    return (await walkPackageResponse(supabase, id, PRIVATE)) ??
      new Response("Walkthrough not found", { status: 404, headers: PRIVATE });
  } catch (error) {
    console.error("[kvjob] could not write the job file", { walkthroughId: id, error });
    return new Response("We couldn't make the job file. Try again.", { status: 500, headers: PRIVATE });
  }
}
