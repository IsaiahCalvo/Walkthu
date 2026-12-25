import { getCurrentUser } from "@/lib/auth";
import {
  buildNodeListCsv,
  buildNodeListRows,
  nodeListFileName,
  type NodeListInput,
} from "@/lib/node-list-export";
import { buildNodeListXlsx } from "@/lib/node-list-xlsx";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";
import { loadSuiteFields, withSuiteFields } from "@/lib/walkthrough-read-model/suite-fields";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/server";
import { readCuePages } from "@/lib/transcript-cue-pages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;
const MAX_CUES = 20_000;

/** Cues of the transcript that matches the recording the node ranges use. */
async function loadCuesForRanges(
  walkthroughId: string,
  details: NonNullable<Awaited<ReturnType<typeof getWalkthroughDetails>>>,
): Promise<NodeListInput["transcriptCues"]> {
  const recordingId =
    details.audioRanges[0]?.recording_id ??
    details.latestCompletedRecording?.id ??
    null;
  if (!recordingId) return [];
  const candidates = details.transcripts.filter((t) => t.recording_id === recordingId);
  const transcript =
    candidates.find((t) => t.kind === "cleaned") ??
    candidates.find((t) => t.kind === "raw");
  if (!transcript) return [];
  const supabase = await createClient();
  const { data, error } = await readCuePages<NodeListInput["transcriptCues"][number]>((start, end) => supabase
    .from("transcript_cues")
    .select("start_ms,end_ms,text")
    .eq("transcript_id", transcript.id)
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .order("cue_index", { ascending: true })
    .order("id", { ascending: true })
    .range(start, end), MAX_CUES);
  if (error || !data) throw new Error("Could not read the full transcript.");
  return data;
}

export async function GET(
  request: Request,
  ctx: { params: Params },
): Promise<Response> {
  if (!(await getCurrentUser())) {
    return new Response("Sign in to download the node list.", {
      status: 401,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  const { id } = await ctx.params;
  const details = await getWalkthroughDetails(id, { detailLevel: "full" });
  if (!details) {
    return new Response("Walkthrough not found", {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  const format = new URL(request.url).searchParams.get("format");
  const excel = format === "xlsx";
  const transcriptCues = format === "summary" || details.audioRanges.length === 0
    ? [] : await loadCuesForRanges(id, details).catch(() => null);
  if (transcriptCues === null) {
    return new Response("Could not load the full transcript. Try downloading the node list again.", {
      status: 503, headers: { "Cache-Control": "private, no-store" },
    });
  }
  // The read model leaves places out while the `suite` flag is off, though they
  // are saved all the same, so a file that has columns for them reads them here.
  const nodes = details.pageLocations ? details.nodes : withSuiteFields(
    details.nodes,
    (await loadSuiteFields({ supabase: await createClient(), walkthroughId: id })).nodeFields,
  );
  const input: NodeListInput = {
    walkthroughName: details.name,
    floors: details.floors,
    pageOrder: details.pageOrder,
    nodes,
    nodeTypes: details.nodeTypes,
    nodeMedia: details.nodeMedia,
    nodeAudio: details.nodeAudio,
    nodeNotes: details.nodeNotes,
    audioRanges: details.audioRanges,
    transcriptCues,
    // The clock of the person downloading, as the host reads it from their network.
    timeZone: request.headers.get("x-vercel-ip-timezone"),
  };
  if (format === "summary") {
    const summaries = buildNodeListRows(input, (node, row) => [node.id, ...row])
      .map(([id, name, category, plan, page, building, wing, floor, location, , , notes]) => ({
        id, name, category, plan, page, building, wing, floor, location, notes,
      }));
    return Response.json(summaries, { headers: { "Cache-Control": "private, no-store" } });
  }
  const fileName = nodeListFileName(details.name).replace(/\.csv$/, excel ? ".xlsx" : ".csv");
  return new Response(excel ? await buildNodeListXlsx(input) : buildNodeListCsv(input), {
    headers: {
      "Content-Type": excel ? XLSX_CONTENT_TYPE : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
