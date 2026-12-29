import { buildNodeListCsv, buildNodeListRows, nodeListFileName, type NodeListInput } from "@/lib/node-list-export";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";

/** A walk's node list as a file, or as the rows PowerPoint shows ("summary"). */
export async function nodeListResponse(
  details: WalkthroughDetails,
  { format, transcriptCues, timeZone }: { format: string | null; transcriptCues: NodeListInput["transcriptCues"]; timeZone: string | null },
): Promise<Response> {
  const input: NodeListInput = {
    walkthroughName: details.name,
    floors: details.floors,
    pageOrder: details.pageOrder,
    nodes: details.nodes,
    nodeTypes: details.nodeTypes,
    nodeMedia: details.nodeMedia,
    nodeAudio: details.nodeAudio,
    nodeNotes: details.nodeNotes,
    audioRanges: details.audioRanges,
    transcriptCues,
    timeZone,
  };
  if (format === "summary") {
    const summaries = buildNodeListRows(input, (node, row) => [node.id, ...row])
      .map(([id, name, category, plan, page, building, wing, floor, location, , , notes]) => ({
        id, name, category, plan, page, building, wing, floor, location, notes,
      }));
    return Response.json(summaries, { headers: { "Cache-Control": "private, no-store" } });
  }
  const excel = format === "xlsx";
  const fileName = nodeListFileName(details.name).replace(/\.csv$/, excel ? ".xlsx" : ".csv");
  const body = excel ? await (await import("@/lib/node-list-xlsx")).buildNodeListXlsx(input) : buildNodeListCsv(input);
  return new Response(body, {
    headers: {
      "Content-Type": excel ? XLSX_CONTENT_TYPE : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
