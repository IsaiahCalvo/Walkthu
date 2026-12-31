import { describe, expect, it } from "vitest";
import type {
  NodeTypeRecord,
  TemplateRecord,
  WalkthroughDetails,
} from "@/lib/walkthroughs";
import {
  addWalkthroughRest,
  applyNodeTypePatchToRegistry,
  mergeWalkthroughPayload,
  nodeTypeSignature,
  replaceWalkthroughContent,
  templateSignature,
} from "./tab-shell-payload";

function makeNodeType(overrides: Partial<NodeTypeRecord> = {}): NodeTypeRecord {
  return {
    id: "type-1",
    template_id: "template-1",
    walkthrough_id: null,
    name: "Issue",
    color: "#111111",
    fill_color: "#ffffff",
    text_color: "#111111",
    glyph: "!",
    icon_storage_path: null,
    icon_mode: null,
    icon_offset_x: null,
    icon_offset_y: null,
    icon_scale: null,
    iconSignedUrl: null,
    ...overrides,
  };
}

function makeTemplate(
  nodeTypes: NodeTypeRecord[],
  overrides: Partial<TemplateRecord> = {},
): TemplateRecord {
  return {
    id: "template-1",
    name: "Punch",
    description: null,
    nodeTypes,
    ...overrides,
  };
}

function makeDetails(
  overrides: Partial<WalkthroughDetails> = {},
): WalkthroughDetails {
  const nodeTypes = overrides.nodeTypes ?? [makeNodeType()];
  return {
    id: "walk-1",
    name: "Walkthrough",
    address: null,
    status: "ready",
    updated_at: "2026-05-29T00:00:00.000Z",
    owner_id: "user-1",
    floors: [
      {
        id: "floor-1",
        name: "Level 1",
        level_index: 0,
        active_asset_id: null,
        floor_assets: [],
      },
    ],
    shares: [],
    nodes: [],
    nodeTypes,
    templates: overrides.templates ?? [makeTemplate(nodeTypes)],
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
    nodeNotes: {},
    walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
    ...overrides,
  };
}

describe("tab-shell payload signatures", () => {
  it("changes node type signatures when visual fields change", () => {
    const base = makeDetails();
    const updated = makeDetails({
      nodeTypes: [makeNodeType({ iconSignedUrl: "signed://icon" })],
    });

    expect(nodeTypeSignature(updated)).not.toBe(nodeTypeSignature(base));
  });

  it("changes template signatures when template membership changes", () => {
    const baseNodeType = makeNodeType();
    const addedNodeType = makeNodeType({ id: "type-2", name: "Photo" });
    const base = makeDetails({
      nodeTypes: [baseNodeType, addedNodeType],
      templates: [makeTemplate([baseNodeType])],
    });
    const updated = makeDetails({
      nodeTypes: [baseNodeType, addedNodeType],
      templates: [makeTemplate([baseNodeType, addedNodeType])],
    });

    expect(templateSignature(updated)).not.toBe(templateSignature(base));
  });
});

describe("mergeWalkthroughPayload", () => {
  it("registers the first payload for a walkthrough", () => {
    const details = makeDetails();
    const next = mergeWalkthroughPayload(new Map(), details);

    expect(next.get("walk-1")).toBe(details);
  });

  it("keeps the previous registry when only heavy viewer slices change", () => {
    const existing = makeDetails();
    const incoming = makeDetails({
      address: "new address",
      floors: [],
      nodes: [
        {
          id: "node-1",
          floor_id: "floor-1",
          title: "Pin",
          pageIndex: 0,
          xPct: 20,
          yPct: 30,
          updated_at: "2026-05-29T00:00:00.000Z",
        },
      ],
    });
    const prev = new Map([["walk-1", existing]]);

    expect(mergeWalkthroughPayload(prev, incoming)).toBe(prev);
  });

  it("merges only templates and node types when appearance data changes", () => {
    const existing = makeDetails();
    const updatedNodeType = makeNodeType({ fill_color: "#eeeeee" });
    const incoming = makeDetails({
      nodeTypes: [updatedNodeType],
      templates: [makeTemplate([updatedNodeType])],
    });
    const prev = new Map([["walk-1", existing]]);
    const next = mergeWalkthroughPayload(prev, incoming);
    const merged = next.get("walk-1");

    expect(next).not.toBe(prev);
    expect(merged?.floors).toBe(existing.floors);
    expect(merged?.nodes).toBe(existing.nodes);
    expect(merged?.nodeTypes).toBe(incoming.nodeTypes);
    expect(merged?.templates).toBe(incoming.templates);
  });

  it("hydrates secondary data while retaining current primary state", () => {
    const existing = makeDetails({
      detailLevel: "initial",
      nodeContentAuditComplete: false,
      name: "Locally edited title",
      nodes: [
        {
          id: "local-node",
          floor_id: "floor-1",
          title: "Unsaved pin",
          pageIndex: 0,
          xPct: 20,
          yPct: 30,
          updated_at: "2026-05-29T00:00:00.000Z",
        },
      ],
    });
    const incoming = makeDetails({
      detailLevel: "full",
      nodeContentAuditComplete: true,
      name: "Stale server title",
      floors: [],
      nodes: [],
      notes: [
        {
          id: "note-1",
          node_id: null,
          floor_id: null,
          walkthrough_id: "walk-1",
          input_kind: "rich_text",
          text: "Loaded later",
          updated_at: "2026-05-29T00:00:00.000Z",
        },
      ],
    });
    const prev = new Map([["walk-1", existing]]);
    const next = mergeWalkthroughPayload(prev, incoming);
    const merged = next.get("walk-1");

    expect(next).not.toBe(prev);
    expect(merged?.detailLevel).toBe("full");
    expect(merged?.nodeContentAuditComplete).toBe(true);
    expect(merged?.name).toBe("Locally edited title");
    expect(merged?.floors).toBe(existing.floors);
    expect(merged?.nodes).toBe(existing.nodes);
    expect(merged?.nodeTypes).toBe(existing.nodeTypes);
    expect(merged?.templates).toBe(existing.templates);
    expect(merged?.notes).toBe(incoming.notes);
    expect(merged?.nodeMedia).toBe(incoming.nodeMedia);
  });

  it("adopts loaded floors when a cached 0-floor walkthrough receives floors (#417)", () => {
    const emptyInitial = makeDetails({
      detailLevel: "initial",
      floors: [],
      nodes: [],
    });
    const hydratedWithFloor = makeDetails({
      detailLevel: "full",
      nodes: [
        {
          id: "node-loaded",
          floor_id: "floor-1",
          title: "Camera 1",
          pageIndex: 0,
          xPct: 40,
          yPct: 50,
          updated_at: "2026-11-26T00:00:00.000Z",
        },
      ],
    });
    const prev = new Map([["walk-1", emptyInitial]]);
    const next = mergeWalkthroughPayload(prev, hydratedWithFloor);
    const merged = next.get("walk-1");

    expect(merged?.floors).toBe(hydratedWithFloor.floors);
    expect(merged?.nodes).toBe(hydratedWithFloor.nodes);
    expect(merged?.detailLevel).toBe("full");

    // Also works when both cached and incoming payloads are at the same detail level.
    const emptyFull = makeDetails({ detailLevel: "full", floors: [], nodes: [] });
    const refreshedFull = mergeWalkthroughPayload(
      new Map([["walk-1", emptyFull]]),
      hydratedWithFloor,
    );
    expect(refreshedFull.get("walk-1")?.floors).toBe(hydratedWithFloor.floors);
    expect(refreshedFull.get("walk-1")?.nodes).toBe(hydratedWithFloor.nodes);
  });
});

describe("addWalkthroughRest (KAL-982)", () => {
  const rest = {
    id: "walkthrough-1",
    detailLevel: "rest" as const,
    nodeContentAudit: { "node-1": { mediaCount: 1, audioCount: 0, hasNotes: false } },
    nodeContentAuditComplete: true,
    shares: [],
    mediaAssets: [{ id: "photo-1" } as WalkthroughDetails["mediaAssets"][number]],
    notes: [],
    transcripts: [],
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {},
    walkthroughNotes: null,
    hasCleanedTranscript: false,
    audioRanges: [],
  };

  it("adds the attachments and keeps the plans and Nodes on screen", () => {
    const existing = { ...makeDetails(), detailLevel: "initial" as const };
    const next = addWalkthroughRest(new Map([[existing.id, existing]]), { ...rest, id: existing.id });
    expect(next.get(existing.id)).toMatchObject({ detailLevel: "full", mediaAssets: [{ id: "photo-1" }] });
    expect(next.get(existing.id)?.floors).toBe(existing.floors);
    expect(next.get(existing.id)?.nodes).toBe(existing.nodes);
    expect(next.get(existing.id)?.nodeTypes).toBe(existing.nodeTypes);
  });

  it("leaves a walk that was closed, or loaded in full, alone", () => {
    const none = new Map<string, WalkthroughDetails>();
    expect(addWalkthroughRest(none, rest)).toBe(none);
    const full = { ...makeDetails(), detailLevel: "full" as const };
    const loaded = new Map([[full.id, full]]);
    expect(addWalkthroughRest(loaded, { ...rest, id: full.id })).toBe(loaded);
  });
});

describe("replaceWalkthroughContent", () => {
  it("takes the new content but keeps the loaded floors", () => {
    const existing = makeDetails();
    const incoming = makeDetails({
      floors: [],
      nodes: [
        {
          id: "node-copy",
          floor_id: "floor-1",
          title: "Pin",
          pageIndex: 1000001,
          xPct: 20,
          yPct: 30,
          updated_at: "2026-11-14T00:00:00.000Z",
        },
      ] as WalkthroughDetails["nodes"],
    });
    const next = replaceWalkthroughContent(new Map([["walk-1", existing]]), incoming);
    expect(next.get("walk-1")?.nodes.map((node) => node.id)).toEqual(["node-copy"]);
    expect(next.get("walk-1")?.floors).toBe(existing.floors);
    // Nothing to replace for a walkthrough that is not open.
    const empty = new Map<string, WalkthroughDetails>();
    expect(replaceWalkthroughContent(empty, incoming)).toBe(empty);
  });

  it("takes in a plan added to the walk and keeps the loaded ones as they are (KAL-1054)", () => {
    const open = makeDetails();
    const [floor] = open.floors;
    const fresh = makeDetails({ floors: [{ ...floor! }, { ...floor!, id: "floor-2" }] });
    const floors = replaceWalkthroughContent(new Map([["walk-1", open]]), fresh).get("walk-1")!.floors;
    expect(floors.map(({ id }) => id)).toEqual(["floor-1", "floor-2"]);
    expect(floors[0]).toBe(floor);
  });

  it("adopts incoming floors when the existing cached entry had 0 floors (#417)", () => {
    const existingEmpty = makeDetails({ floors: [] });
    const incomingWithFloors = makeDetails();
    const next = replaceWalkthroughContent(
      new Map([["walk-1", existingEmpty]]),
      incomingWithFloors,
    );

    expect(next.get("walk-1")?.floors).toBe(incomingWithFloors.floors);
  });
});

describe("applyNodeTypePatchToRegistry", () => {
  it("patches matching node types in registry and template rows", () => {
    const details = makeDetails();
    const prev = new Map([["walk-1", details]]);
    const next = applyNodeTypePatchToRegistry(prev, {
      id: "type-1",
      fill_color: "#f8fafc",
      icon_mode: "fullbleed",
    });
    const updated = next.get("walk-1");

    expect(next).not.toBe(prev);
    expect(updated?.nodeTypes[0]?.fill_color).toBe("#f8fafc");
    expect(updated?.nodeTypes[0]?.icon_mode).toBe("fullbleed");
    expect(updated?.templates[0]?.nodeTypes[0]?.fill_color).toBe("#f8fafc");
    expect(updated?.templates[0]?.nodeTypes[0]?.icon_mode).toBe("fullbleed");
  });

  it("keeps the previous registry when the patch has no matching node type", () => {
    const prev = new Map([["walk-1", makeDetails()]]);

    expect(
      applyNodeTypePatchToRegistry(prev, {
        id: "missing-type",
        fill_color: "#f8fafc",
      }),
    ).toBe(prev);
  });
});
