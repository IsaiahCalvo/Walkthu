import { notFound } from "next/navigation";
import { MarqueeViewerFixture } from "../marquee-selection/viewer-fixture";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

function safeRunId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw)) return raw;
  const slug = raw?.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  return slug ? `dev-marquee-${slug}` : "dev-marquee";
}

function buildFixture(id: string, stress = false, vertices = false): WalkthroughDetails {
  const floorId="10000000-0000-4000-8000-000000000001";
  const assetId="20000000-0000-4000-8000-000000000001";
  return {
    id,
    name: "Selection parity fixture",
    address: "Dev fixture",
    status: "active",
    updated_at: "2026-06-04T00:00:00.000Z",
    owner_id: "dev",
    floors: [
      {
        id: floorId,
        name: "Fixture Floor",
        level_index: 0,
        active_asset_id: assetId,
        floor_assets: [
          {
            id: assetId,
            kind: "floor_plan",
            format: "pdf",
            storage_path: "dev/marquee-fixture.svg",
            original_filename: "selection-parity.pdf",
            width: 960,
            height: 640,
            signedUrl: `/dev/selection-parity/file${stress ? "?stress=1" : ""}`,
          },
        ],
      },
    ],
    shares: [],
    nodes: [], nodeTypes: [], templates: [],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {}, walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {[`${floorId}:0`]:[
      {id:"30000000-0000-4000-8000-000000000001",walkthrough_id:id,floor_id:floorId,pageIndex:0,kind:"pen",revision:1,updated_at:"2026-10-25T00:00:00Z",stroke:{color:"#22c55e",widthPx:3,opacity:1,points:[{xPct:.15,yPct:.5},{xPct:.35,yPct:.5},{xPct:.35,yPct:.6},{xPct:.15,yPct:.6},{xPct:.15,yPct:.5}],geometry:{type:"centerline",segments:[[{xPct:.15,yPct:.5},{xPct:.35,yPct:.5},{xPct:.35,yPct:.6},{xPct:.15,yPct:.6},{xPct:.15,yPct:.5}]]},shape:{kind:"rect"}}}
      ,...(vertices?([
        {id:"30000000-0000-4000-8000-000000000002",kind:"polygon",points:[{xPct:.55,yPct:.24},{xPct:.8,yPct:.2},{xPct:.85,yPct:.38},{xPct:.6,yPct:.4},{xPct:.55,yPct:.24}]},
        {id:"30000000-0000-4000-8000-000000000003",kind:"polyline",points:[{xPct:.5,yPct:.68},{xPct:.65,yPct:.78},{xPct:.8,yPct:.68}]},
        {id:"30000000-0000-4000-8000-000000000004",kind:"line",points:[{xPct:.15,yPct:.72},{xPct:.4,yPct:.8}]},
        {id:"30000000-0000-4000-8000-000000000005",kind:"rect",points:[{xPct:.55,yPct:.5},{xPct:.8,yPct:.5},{xPct:.8,yPct:.56},{xPct:.55,yPct:.56},{xPct:.55,yPct:.5}]},
      ] as const).map(shape=>({id:shape.id,walkthrough_id:id,floor_id:floorId,pageIndex:0,kind:"pen" as const,revision:1,updated_at:"2026-10-26T00:00:00Z",stroke:{...(shape.id.endsWith("005")?{lineStyle:"cloud" as const}:{}),color:"#000000",widthPx:3,opacity:1,points:shape.points.map(p=>({...p})),geometry:{type:"centerline" as const,segments:[shape.points.map(p=>({...p}))]},shape:{kind:shape.kind}}})):[])
    ]},
  };
}

export default async function MarqueeSelectionDevPage({
  searchParams,
}: {
  searchParams: Promise<{ run?: string | string[] | undefined; pdf?: string; edit?: string; tabs?: string; uuid?:string; stress?:string; vertices?:string }>;
}) {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const query = await searchParams;
  return (
    <MarqueeViewerFixture
      initialData={buildFixture(safeRunId(query.run??"11111111-1111-4111-8111-111111111111"), query.stress === "1", query.vertices === "1")}
      withTabs={query.tabs === "1"}
      mode={query.edit === "0" ? "readonly" : "edit"}
    />
  );
}
