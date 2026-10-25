import { notFound } from "next/navigation";
import { MarqueeViewerFixture } from "./viewer-fixture";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

const floorSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
  <rect width="960" height="640" fill="#f8fafc"/>
  <rect x="48" y="48" width="864" height="544" fill="#fff" stroke="#0f172a" stroke-width="4"/>
  <line x1="312" y1="48" x2="312" y2="592" stroke="#94a3b8" stroke-width="3"/>
  <line x1="624" y1="48" x2="624" y2="592" stroke="#94a3b8" stroke-width="3"/>
  <line x1="48" y1="320" x2="912" y2="320" stroke="#94a3b8" stroke-width="3"/>
  <text x="86" y="110" fill="#334155" font-family="Arial" font-size="28">Marquee selection fixture</text>
</svg>
`.trim();

function safeRunId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw)) return raw;
  const slug = raw?.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  return slug ? `dev-marquee-${slug}` : "dev-marquee";
}

function buildFixture(id: string, pdf: boolean, uuid = false): WalkthroughDetails {
  const floorId=uuid?"10000000-0000-4000-8000-000000000001":"floor-1";
  const assetId=uuid?"20000000-0000-4000-8000-000000000001":"asset-1";
  return {
    id,
    name: "Marquee Selection Harness",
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
            format: pdf ? "pdf" : "png",
            storage_path: "dev/marquee-fixture.svg",
            original_filename: "marquee-fixture.svg",
            width: 960,
            height: 640,
            signedUrl: pdf ? "/api/dev/embedpdf-sample/file" : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(floorSvg)}`,
          },
        ],
      },
    ],
    shares: [],
    nodes: [
      {
        id: "node-window",
        floor_id: floorId,
        nodeTypeId: "type-a",
        title: "Window target",
        pageIndex: 0,
        xPct: 0.26,
        yPct: 0.34,
        updated_at: "2026-06-04T00:00:00.000Z",
        created_during_recording_id: null,
      },
      {
        id: "node-crossing",
        floor_id: floorId,
        nodeTypeId: "type-b",
        title: "Crossing target",
        pageIndex: 0,
        xPct: 0.62,
        yPct: 0.34,
        updated_at: "2026-06-04T00:00:00.000Z",
        created_during_recording_id: null,
      },
    ],
    nodeTypes: [
      {
        id: "type-a",
        template_id: "template-1",
        walkthrough_id: null,
        name: "A",
        color: "#0f766e",
        fill_color: "#ffffff",
        text_color: "#0f766e",
        glyph: "A",
        icon_storage_path: null,
        icon_mode: "inset",
        icon_offset_x: 0,
        icon_offset_y: 0,
        icon_scale: 1,
        iconSignedUrl: null,
      },
      {
        id: "type-b",
        template_id: "template-1",
        walkthrough_id: null,
        name: "B",
        color: "#b45309",
        fill_color: "#ffffff",
        text_color: "#b45309",
        glyph: "B",
        icon_storage_path: null,
        icon_mode: "inset",
        icon_offset_x: 0,
        icon_offset_y: 0,
        icon_scale: 1,
        iconSignedUrl: null,
      },
    ],
    templates: [
      {
        id: "template-1",
        name: "Fixture",
        description: null,
        nodeTypes: [],
      },
    ],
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
    nodeNotes: {"node-window":{id:"dev-node-note",node_id:"node-window",floor_id:floorId,walkthrough_id:id,input_kind:"typed",updated_at:"2026-06-04T00:00:00.000Z",text:JSON.stringify({type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"Source node note"}]}]})}},
    walkthroughNotes: { id: "dev-notes", node_id: null, floor_id: null, walkthrough_id: id, input_kind: "typed", updated_at: "2026-06-04T00:00:00.000Z", text: JSON.stringify({ type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "Annotation parity notes" }] },
      { type: "drawingCanvas", attrs: { width: 480, height: 240, dataUrl: null } },
    ] }) },
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
  };
}

export default async function MarqueeSelectionDevPage({
  searchParams,
}: {
  searchParams: Promise<{ run?: string | string[] | undefined; pdf?: string; edit?: string; tabs?: string; uuid?:string }>;
}) {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const query = await searchParams;
  return (
    <MarqueeViewerFixture
      initialData={buildFixture(safeRunId(query.run), query.pdf === "1", query.uuid === "1")}
      withTabs={query.tabs === "1"}
      mode={query.edit === "1" ? "edit" : "readonly"}
    />
  );
}
