import { describe, expect, it } from "vitest";

import {
  ANNOTATION_MUTATION_LIMITS,
  normalizeAnnotationMutation,
  parseAnnotationMutationResult,
} from "./annotation-mutation";

const WALKTHROUGH_ID = "11111111-1111-4111-8111-111111111111";
const MUTATION_ID = "22222222-2222-4222-8222-222222222222";
const ANNOTATION_ID = "33333333-3333-4333-8333-333333333333";

const stroke = {
  points: [
    { xPct: 0.1, yPct: 0.2 },
    { xPct: 0.3, yPct: 0.4 },
  ],
  color: "#111111",
  opacity: 1,
  widthPx: 2,
};

describe("annotation mutation contract", () => {
  it("normalizes legacy points to one canonical segment", () => {
    const result = normalizeAnnotationMutation({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: MUTATION_ID,
      operations: [
        {
          type: "update",
          annotationId: ANNOTATION_ID,
          expectedRevision: 1,
          stroke,
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.operations[0]).toMatchObject({
      type: "update",
      stroke: {
        points: stroke.points,
        geometry: { type: "centerline", segments: [stroke.points] },
      },
    });
  });

  it("preserves disconnected segments without inventing bridge points", () => {
    const segments = [
      [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.2, yPct: 0.3 },
      ],
      [
        { xPct: 0.8, yPct: 0.7 },
        { xPct: 0.9, yPct: 0.8 },
      ],
    ];
    const result = normalizeAnnotationMutation({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: MUTATION_ID,
      operations: [
        {
          type: "update",
          annotationId: ANNOTATION_ID,
          expectedRevision: 2,
          stroke: {
            ...stroke,
            points: segments[0],
            geometry: { type: "centerline", segments },
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.operations[0]).toMatchObject({
      stroke: {
        points: segments[0],
        geometry: { type: "centerline", segments },
      },
    });
  });

  it("round-trips outline polygons with holes", () => {
    const outer = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.9, yPct: 0.1 },
      { xPct: 0.9, yPct: 0.9 },
      { xPct: 0.1, yPct: 0.9 },
    ];
    const hole = [
      { xPct: 0.4, yPct: 0.4 },
      { xPct: 0.6, yPct: 0.4 },
      { xPct: 0.5, yPct: 0.6 },
    ];
    const result = normalizeAnnotationMutation({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: MUTATION_ID,
      operations: [
        {
          type: "update",
          annotationId: ANNOTATION_ID,
          expectedRevision: 1,
          stroke: {
            ...stroke,
            points: outer,
            geometry: { type: "outline", polygons: [[outer, hole]] },
          },
        },
      ],
    });

    expect(result).toMatchObject({
      ok: true,
      value: {
        operations: [
          { stroke: { geometry: { type: "outline", polygons: [[outer, hole]] } } },
        ],
      },
    });
  });

  it.each([
    ["missing payload", null],
    ["bad mutation id", { walkthroughId: WALKTHROUGH_ID, mutationId: "bad", operations: [] }],
    ["empty batch", { walkthroughId: WALKTHROUGH_ID, mutationId: MUTATION_ID, operations: [] }],
    [
      "duplicate target",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          { type: "delete", annotationId: ANNOTATION_ID, expectedRevision: 1 },
          { type: "delete", annotationId: ANNOTATION_ID, expectedRevision: 1 },
        ],
      },
    ],
    [
      "unknown operation key",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "delete",
            annotationId: ANNOTATION_ID,
            expectedRevision: 1,
            extra: true,
          },
        ],
      },
    ],
    [
      "style injection",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "update",
            annotationId: ANNOTATION_ID,
            expectedRevision: 1,
            stroke: { ...stroke, color: "url(javascript:alert(1))" },
          },
        ],
      },
    ],
    [
      "revision beyond int4",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "delete",
            annotationId: ANNOTATION_ID,
            expectedRevision: 2_147_483_648,
          },
        ],
      },
    ],
    [
      "ambiguous geometry",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "update",
            annotationId: ANNOTATION_ID,
            expectedRevision: 1,
            stroke: {
              ...stroke,
              geometry: {
                type: "centerline",
                segments: [stroke.points],
                polygons: [[stroke.points]],
              },
            },
          },
        ],
      },
    ],
  ])("rejects %s", (_label, input) => {
    expect(normalizeAnnotationMutation(input)).toMatchObject({ ok: false });
  });

  it("enforces batch, segment, point, coordinate, style, and JSON budgets", () => {
    const deleteOperation = {
      type: "delete" as const,
      annotationId: ANNOTATION_ID,
      expectedRevision: 1,
    };
    expect(
      normalizeAnnotationMutation({
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: Array.from(
          { length: ANNOTATION_MUTATION_LIMITS.maxOperations + 1 },
          (_, index) => ({
            ...deleteOperation,
            annotationId: `${String(index).padStart(8, "0")}-1111-4111-8111-111111111111`,
          }),
        ),
      }),
    ).toMatchObject({ ok: false });

    for (const badStroke of [
      { ...stroke, points: [{ xPct: -0.01, yPct: 0.2 }] },
      { ...stroke, opacity: 1.01 },
      { ...stroke, widthPx: 0 },
      { ...stroke, color: `#${"1".repeat(100)}` },
      { ...stroke, color: "#12345" },
      { ...stroke, color: "#1234567" },
      {
        ...stroke,
        points: [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.2, yPct: 0.2 },
        ],
        geometry: {
          type: "outline",
          polygons: [[[
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.2, yPct: 0.2 },
          ]]],
        },
      },
      {
        ...stroke,
        points: Array.from(
          { length: ANNOTATION_MUTATION_LIMITS.maxPointsPerStroke + 1 },
          () => ({ xPct: 0.5, yPct: 0.5 }),
        ),
      },
    ]) {
      expect(
        normalizeAnnotationMutation({
          walkthroughId: WALKTHROUGH_ID,
          mutationId: MUTATION_ID,
          operations: [
            {
              type: "update",
              annotationId: ANNOTATION_ID,
              expectedRevision: 1,
              stroke: badStroke,
            },
          ],
        }),
      ).toMatchObject({ ok: false });
    }
  });

  it("accepts exact nested geometry and total-point limits and rejects one-over", () => {
    expect(normalizeAnnotationMutation(mutation([update(1, centerlineSegments(64))]))).toMatchObject({
      ok: true,
    });
    expect(normalizeAnnotationMutation(mutation([update(1, centerlineSegments(65))]))).toMatchObject({
      ok: false,
    });

    expect(normalizeAnnotationMutation(mutation([update(1, outlineStroke([1, ...Array(31).fill(1)]))]))).toMatchObject({
      ok: true,
    });
    expect(normalizeAnnotationMutation(mutation([update(1, outlineStroke(Array(33).fill(1)))]))).toMatchObject({
      ok: false,
    });

    expect(normalizeAnnotationMutation(mutation([update(1, outlineStroke([32]))]))).toMatchObject({
      ok: true,
    });
    expect(normalizeAnnotationMutation(mutation([update(1, outlineStroke([33]))]))).toMatchObject({
      ok: false,
    });
    expect(normalizeAnnotationMutation(mutation([update(1, outlineStroke([32, 32, 32, 32]))]))).toMatchObject({
      ok: true,
    });
    expect(normalizeAnnotationMutation(mutation([update(1, outlineStroke([32, 32, 32, 32, 1]))]))).toMatchObject({
      ok: false,
    });

    const exactPointLimit = mutation([
      update(1, centerlinePoints(10_000, { xPct: 0, yPct: 0 })),
      update(2, centerlinePoints(10_000, { xPct: 0, yPct: 0 })),
    ]);
    expect(encodedBytes(exactPointLimit)).toBeLessThan(
      ANNOTATION_MUTATION_LIMITS.maxJsonBytes,
    );
    expect(normalizeAnnotationMutation(exactPointLimit)).toMatchObject({ ok: true });
    expect(
      normalizeAnnotationMutation(
        mutation([
          ...exactPointLimit.operations,
          update(3, centerlinePoints(1, { xPct: 0, yPct: 0 })),
        ]),
      ),
    ).toMatchObject({ ok: false });

    const oversizedJson = mutation([
      update(
        1,
        centerlinePoints(10_000, {
          xPct: 0.12345678901234568,
          yPct: 0.8765432109876543,
        }),
      ),
    ]);
    expect(encodedBytes(oversizedJson)).toBeGreaterThan(
      ANNOTATION_MUTATION_LIMITS.maxJsonBytes,
    );
    expect(normalizeAnnotationMutation(oversizedJson)).toMatchObject({ ok: false });
  });

  it("accepts only the exact authoritative next revision and live update row", () => {
    const normalized = normalizeAnnotationMutation(
      mutation([update(1, centerlineSegments(1))]),
    );
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;
    const operation = normalized.value.operations[0];
    if (!operation || operation.type !== "update") return;
    const row = {
      id: operation.annotationId,
      revision: 2,
      updatedAt: "2026-07-14T16:00:00.000Z",
      deletedAt: null,
      stroke: operation.stroke,
    };

    expect(
      parseAnnotationMutationResult(normalized.value, {
        mutationId: MUTATION_ID,
        annotations: [row],
      }),
    ).toMatchObject({ ok: true, annotations: [{ revision: 2 }] });
    expect(
      parseAnnotationMutationResult(normalized.value, {
        mutationId: MUTATION_ID,
        annotations: [{ ...row, revision: 3 }],
      }),
    ).toEqual({ ok: false, reason: "Save failed." });
    expect(
      parseAnnotationMutationResult(normalized.value, {
        mutationId: MUTATION_ID,
        annotations: [{ ...row, deletedAt: "2026-07-14T16:00:00.000Z" }],
      }),
    ).toEqual({ ok: false, reason: "Save failed." });
  });
});

function annotationId(index: number) {
  return `${index.toString(16).padStart(8, "0")}-1111-4111-8111-111111111111`;
}

function mutation(operations: unknown[]) {
  return { walkthroughId: WALKTHROUGH_ID, mutationId: MUTATION_ID, operations };
}

function update(index: number, nextStroke: unknown) {
  return {
    type: "update",
    annotationId: annotationId(index),
    expectedRevision: 1,
    stroke: nextStroke,
  };
}

function centerlineSegments(segmentCount: number) {
  const segments = Array.from({ length: segmentCount }, (_, index) => [
    { xPct: index / Math.max(segmentCount, 1), yPct: 0 },
  ]);
  return {
    ...stroke,
    points: segments[0],
    geometry: { type: "centerline", segments },
  };
}

function centerlinePoints(
  pointCount: number,
  point: { xPct: number; yPct: number },
) {
  const first = [point];
  const remainder = Array.from({ length: Math.max(pointCount - 1, 0) }, () => point);
  return {
    ...stroke,
    points: first,
    geometry: {
      type: "centerline",
      segments: remainder.length > 0 ? [first, remainder] : [first],
    },
  };
}

function outlineStroke(ringsByPolygon: number[]) {
  const ring = [
    { xPct: 0, yPct: 0 },
    { xPct: 1, yPct: 0 },
    { xPct: 0, yPct: 1 },
  ];
  const polygons = ringsByPolygon.map((ringCount) =>
    Array.from({ length: ringCount }, () => ring),
  );
  return {
    ...stroke,
    points: ring,
    geometry: { type: "outline", polygons },
  };
}

function encodedBytes(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}
