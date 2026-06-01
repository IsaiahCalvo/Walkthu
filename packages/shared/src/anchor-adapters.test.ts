import { describe, expect, it } from "vitest";
import { anchorToStableKey, isAnchorRef } from "./anchors";
import {
  createDocumentAnchor,
  createNoteTextAnchor,
  createPageAnchor,
  createPagePointAnchor,
  createPageRegionAnchor,
  createPinAnchor,
  createTimeRangeAnchor,
  createTranscriptTextAnchor,
} from "./anchor-adapters";

describe("anchor adapter helpers", () => {
  it("creates document, page, and normalized page point anchors", () => {
    const document = createDocumentAnchor({ walkthroughId: "walk-1" });
    const page = createPageAnchor({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      pageIndex: 2,
      label: "Sheet 3",
    });
    const point = createPagePointAnchor({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      pageIndex: 2,
      xPct: 1.23456,
      yPct: -0.25,
    });

    expect(document).toMatchObject({ kind: "document", walkthroughId: "walk-1" });
    expect(page).toMatchObject({ kind: "page", floorId: "floor-1", pageIndex: 2 });
    expect(point).toMatchObject({
      kind: "page_point",
      floorId: "floor-1",
      pageIndex: 2,
      xPct: 1,
      yPct: 0,
    });
    expect([document, page, point].every(isAnchorRef)).toBe(true);
    expect(anchorToStableKey(page)).toBe("page:walk-1:floor-1:2");
  });

  it("creates pin anchors with normalized page point fallbacks", () => {
    const pin = createPinAnchor({
      walkthroughId: "walk-1",
      nodeId: "node-1",
      floorId: "floor-1",
      pageIndex: 0,
      xPct: 0.123456,
      yPct: 1.25,
      label: "Door pin",
    });

    expect(pin).toEqual({
      kind: "pin",
      version: 1,
      walkthroughId: "walk-1",
      nodeId: "node-1",
      label: "Door pin",
      fallback: {
        kind: "page_point",
        version: 1,
        walkthroughId: "walk-1",
        floorId: "floor-1",
        pageIndex: 0,
        xPct: 0.1235,
        yPct: 1,
      },
    });
    expect(isAnchorRef(pin)).toBe(true);
    expect(anchorToStableKey(pin)).toBe("pin:walk-1:node-1");
    expect(
      anchorToStableKey({
        ...pin,
        fallback: createPagePointAnchor({
          walkthroughId: "walk-1",
          floorId: "floor-1",
          pageIndex: 0,
          xPct: 0.9,
          yPct: 0.1,
        }),
      }),
    ).toBe(anchorToStableKey(pin));
  });

  it("creates page region anchors with normalized geometry and page fallbacks", () => {
    const region = createPageRegionAnchor({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      pageIndex: 4,
      rects: [{ xPct: 0.9, yPct: -0.1, wPct: 0.4, hPct: 0.33335 }],
      paths: [
        [
          { xPct: -0.25, yPct: 0.44444 },
          { xPct: 0.5, yPct: 1.25 },
        ],
      ],
      pdfSource: {
        rects: [[10, 20, 30, 40]],
        pageRotation: 90,
        viewportScale: 1.5,
      },
    });

    expect(region).toMatchObject({
      kind: "page_region",
      floorId: "floor-1",
      pageIndex: 4,
      rects: [{ xPct: 0.9, yPct: 0, wPct: 0.1, hPct: 0.2333 }],
      paths: [
        [
          { xPct: 0, yPct: 0.4444 },
          { xPct: 0.5, yPct: 1 },
        ],
      ],
      fallback: {
        kind: "page",
        walkthroughId: "walk-1",
        floorId: "floor-1",
        pageIndex: 4,
      },
    });
    expect(isAnchorRef(region)).toBe(true);
    expect(anchorToStableKey({ ...region, label: "Renamed region" })).toBe(
      anchorToStableKey(region),
    );
  });

  it("creates time, transcript, and note text anchors with valid fallbacks", () => {
    const timeRange = createTimeRangeAnchor({
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      startMs: 1200.4,
      endMs: 2600.6,
      pinFallback: {
        nodeId: "node-1",
        floorId: "floor-1",
        pageIndex: 1,
        xPct: 1.1,
        yPct: -0.1,
      },
    });
    const transcript = createTranscriptTextAnchor({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      cueIndex: 4.2,
      startOffset: 3.4,
      endOffset: 12.6,
      timeRangeFallback: {
        recordingId: "recording-1",
        startMs: 1200,
        endMs: 2601,
      },
    });
    const note = createNoteTextAnchor({
      walkthroughId: "walk-1",
      noteId: "note-1",
      blockId: "block-1",
      startOffset: 2,
      endOffset: 8,
      fallback: createDocumentAnchor({ walkthroughId: "walk-1" }),
    });

    expect(timeRange).toMatchObject({
      kind: "time_range",
      recordingId: "recording-1",
      startMs: 1200,
      endMs: 2601,
      fallback: {
        kind: "pin",
        nodeId: "node-1",
        fallback: { kind: "page_point", xPct: 1, yPct: 0 },
      },
    });
    expect(transcript).toMatchObject({
      kind: "transcript_text",
      transcriptId: "transcript-1",
      cueIndex: 4,
      startOffset: 3,
      endOffset: 13,
      fallback: { kind: "time_range", recordingId: "recording-1" },
    });
    expect(note).toMatchObject({
      kind: "note_text",
      noteId: "note-1",
      blockId: "block-1",
      fallback: { kind: "document" },
    });
    expect([timeRange, transcript, note].every(isAnchorRef)).toBe(true);
    expect(anchorToStableKey(timeRange)).toBe("time_range:walk-1:recording-1:1200:2601");
    expect(anchorToStableKey(transcript)).toBe(
      "transcript_text:walk-1:transcript-1::4:3:13",
    );
    expect(anchorToStableKey(note)).toBe("note_text:walk-1:note-1:block-1:2:8");
  });

  it("rejects missing ids and invalid anchor ranges", () => {
    expect(() =>
      createPinAnchor({
        walkthroughId: "walk-1",
        nodeId: "",
        floorId: "floor-1",
        pageIndex: 0,
        xPct: 0.5,
        yPct: 0.5,
      }),
    ).toThrow("nodeId");
    expect(() =>
      createPageRegionAnchor({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        pageIndex: 0,
        rects: [],
      }),
    ).toThrow("page_region");
    expect(() =>
      createTranscriptTextAnchor({
        walkthroughId: "walk-1",
        transcriptId: "transcript-1",
      }),
    ).toThrow("cueId or cueIndex");
    expect(() =>
      createTimeRangeAnchor({
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        startMs: 2000,
        endMs: 1000,
      }),
    ).toThrow("endMs");
  });
});
