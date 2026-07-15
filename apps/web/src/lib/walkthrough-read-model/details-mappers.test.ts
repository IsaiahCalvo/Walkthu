import { describe, expect, it } from "vitest";
import {
  mapAnnotationsByPage,
  mapAudioRanges,
  mapTranscriptInsights,
  mapNodes,
  partitionMedia,
  partitionNotes,
  type RawNode,
} from "./details-mappers";
import type { MediaRecord, NoteRecord } from "./types";

describe("walkthrough details mappers", () => {
  it("maps nodes with canonical coordinates and recording timestamps", () => {
    const nodes = mapNodes(
      [
        {
          id: "node-1",
          floor_id: "floor-1",
          node_type_id: null,
          title: "Kitchen",
          page_index: null,
          x_pct: "0.125" as unknown as number,
          y_pct: null,
          updated_at: "2026-01-02T00:00:00Z",
          created_during_recording_id: "rec-1",
        },
      ],
      new Map([["rec-1", "2026-01-01T00:00:00Z"]]),
    );

    expect(nodes).toEqual([
      {
        id: "node-1",
        floor_id: "floor-1",
        nodeTypeId: null,
        title: "Kitchen",
        pageIndex: 0,
        xPct: 0.125,
        yPct: 0,
        updated_at: "2026-01-02T00:00:00Z",
        created_during_recording_id: "rec-1",
        createdDuringRecordingStartedAt: "2026-01-01T00:00:00Z",
      },
    ]);
  });

  it("normalizes invalid canonical node coordinates before rendering", () => {
    const nodes = mapNodes(
      [
        makeRawNode({
          id: "node-negative",
          page_index: -1,
          x_pct: -0.25,
          y_pct: 1.25,
        }),
        makeRawNode({
          id: "node-fractional",
          page_index: 1.5,
          x_pct: Number.NaN,
          y_pct: Number.POSITIVE_INFINITY,
        }),
        makeRawNode({
          id: "node-non-finite-page",
          page_index: Number.POSITIVE_INFINITY,
          x_pct: 0.25,
          y_pct: 0.75,
        }),
      ],
      new Map(),
    );

    expect(
      nodes.map(({ id, pageIndex, xPct, yPct }) => ({
        id,
        pageIndex,
        xPct,
        yPct,
      })),
    ).toEqual([
      { id: "node-negative", pageIndex: 0, xPct: 0, yPct: 1 },
      { id: "node-fractional", pageIndex: 0, xPct: 0, yPct: 0 },
      { id: "node-non-finite-page", pageIndex: 0, xPct: 0.25, yPct: 0.75 },
    ]);
  });

  it("partitions media without exposing global audio as gallery media", () => {
    const media: MediaRecord[] = [
      makeMedia({ id: "photo-1", kind: "photo", node_id: "node-1" }),
      makeMedia({ id: "audio-1", kind: "audio", node_id: "node-1" }),
      makeMedia({ id: "photo-2", kind: "photo", node_id: null }),
      makeMedia({ id: "audio-2", kind: "audio", node_id: null }),
    ];

    expect(partitionMedia(media)).toEqual({
      nodeMedia: { "node-1": [media[0]] },
      nodeAudio: { "node-1": [media[1]] },
      globalMedia: [media[2]],
    });
  });

  it("keeps the newest pin and walkthrough notes", () => {
    const oldNodeNote = makeNote({
      id: "note-old",
      node_id: "node-1",
      updated_at: "2026-01-01T00:00:00Z",
    });
    const newNodeNote = makeNote({
      id: "note-new",
      node_id: "node-1",
      updated_at: "2026-01-02T00:00:00Z",
    });
    const floorNote = makeNote({
      id: "floor-note",
      floor_id: "floor-1",
      updated_at: "2026-01-03T00:00:00Z",
    });
    const walkthroughNote = makeNote({
      id: "walk-note",
      updated_at: "2026-01-04T00:00:00Z",
    });

    expect(
      partitionNotes([oldNodeNote, newNodeNote, floorNote, walkthroughNote]),
    ).toEqual({
      nodeNotes: { "node-1": newNodeNote },
      walkthroughNotes: walkthroughNote,
    });
  });

  it("maps only node-linked audio ranges and coerces numeric fields", () => {
    expect(
      mapAudioRanges([
        {
          id: "range-1",
          recording_id: "rec-1",
          node_id: "node-1",
          start_ms: "100",
          end_ms: "200",
          duration_ms: "100",
        },
        {
          id: "range-2",
          recording_id: "rec-1",
          node_id: null,
          start_ms: 300,
          end_ms: null,
          duration_ms: null,
        },
      ]),
    ).toEqual([
      {
        id: "range-1",
        recording_id: "rec-1",
        node_id: "node-1",
        start_ms: 100,
        end_ms: 200,
        duration_ms: 100,
      },
    ]);
  });

  it("groups valid annotations by floor and page", () => {
    const stroke = {
      points: [{ xPct: 10, yPct: 20 }],
      color: "#111111",
      opacity: 0.5,
      widthPx: 4,
    };

    expect(
      mapAnnotationsByPage([
        {
          id: "ann-1",
          walkthrough_id: "walk-1",
          floor_id: "floor-1",
          page_index: 2,
          kind: "pen",
          stroke,
          version: 1,
          updated_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "ann-2",
          walkthrough_id: "walk-1",
          floor_id: null,
          page_index: 2,
          kind: "highlighter",
          stroke,
          version: 2,
          updated_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "ann-3",
          walkthrough_id: "walk-1",
          floor_id: "floor-1",
          page_index: 2,
          kind: "text",
          stroke,
          version: 3,
          updated_at: "2026-01-01T00:00:00Z",
        },
      ]),
    ).toEqual({
      "floor-1:2": [
        {
          id: "ann-1",
          walkthrough_id: "walk-1",
          floor_id: "floor-1",
          pageIndex: 2,
          kind: "pen",
          stroke,
          revision: 1,
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      "all:2": [
        {
          id: "ann-2",
          walkthrough_id: "walk-1",
          floor_id: null,
          pageIndex: 2,
          kind: "highlighter",
          stroke,
          revision: 2,
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
    });
  });

  it("maps transcript insight generation metadata", () => {
    expect(
      mapTranscriptInsights([
        {
          id: "insight-1",
          recording_id: "recording-1",
          transcript_id: "transcript-1",
          provider: "cloud",
          model: "gemini",
          summary: "Summary",
          talking_points: [],
          sections: [],
          next_steps: [],
          document_json: { type: "doc", content: [] },
          created_at: "2026-05-29T12:00:00.000Z",
          generation_job_id: "job-1",
          source_transcript_id: "transcript-1",
          source_transcript_revision: "2",
          source_hash: "transcript-hash",
          provider_profile: "cloud",
          is_current: true,
          stale_at: null,
          superseded_at: null,
        },
      ]),
    ).toEqual([
      expect.objectContaining({
        id: "insight-1",
        ai: expect.objectContaining({
          generationJobId: "job-1",
          provider: "cloud",
          model: "gemini",
          providerProfile: "cloud",
          freshness: "current",
          sourceTranscriptId: "transcript-1",
          sourceTranscriptRevision: 2,
          source: {
            table: "transcripts",
            id: "transcript-1",
            hash: "transcript-hash",
            revision: "2",
            updatedAt: null,
          },
        }),
      }),
    ]);
  });
});

function makeRawNode(overrides: Partial<RawNode>): RawNode {
  return {
    id: "node-1",
    floor_id: "floor-1",
    node_type_id: null,
    title: "Node",
    page_index: 0,
    x_pct: 0.5,
    y_pct: 0.5,
    updated_at: "2026-01-01T00:00:00Z",
    created_during_recording_id: null,
    ...overrides,
  };
}

function makeMedia(overrides: Partial<MediaRecord>): MediaRecord {
  return {
    id: "media",
    kind: "photo",
    node_id: null,
    captured_at_ms: 0,
    storage_path: "media/path",
    ...overrides,
  };
}

function makeNote(overrides: Partial<NoteRecord>): NoteRecord {
  return {
    id: "note",
    node_id: null,
    floor_id: null,
    walkthrough_id: "walk-1",
    input_kind: "text",
    text: null,
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}
