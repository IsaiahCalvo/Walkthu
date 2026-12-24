import { describe, expect, it } from "vitest";

import {
  ANNOTATION_MUTATION_LIMITS,
  normalizeAnnotationMutation,
  parseAnnotationMutationResult,
} from "./annotation-mutation";

const WALKTHROUGH_ID = "11111111-1111-4111-8111-111111111111";
const MUTATION_ID = "22222222-2222-4222-8222-222222222222";
const ANNOTATION_ID = "33333333-3333-4333-8333-333333333333";
const FLOOR_ID = "44444444-4444-4444-8444-444444444444";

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
  it("accepts bounded text annotations and rejects blank text", () => {
    const box = [
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.2 },
      { xPct: 0.5, yPct: 0.3 },
      { xPct: 0.1, yPct: 0.3 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const input = {
      walkthroughId: WALKTHROUGH_ID,
      mutationId: MUTATION_ID,
      operations: [{
        type: "create",
        annotationId: ANNOTATION_ID,
        floorId: FLOOR_ID,
        pageIndex: 0,
        kind: "pen",
        stroke: {
          points: box,
          geometry: { type: "centerline", segments: [box] },
          color: "#111111",
          opacity: 1,
          widthPx: 1,
          text: { kind: "text", value: "Room 201", fontSizePx: 16 },
        },
      }],
    };
    expect(normalizeAnnotationMutation(input)).toMatchObject({ ok: true });
    expect(normalizeAnnotationMutation({
      ...input,
      operations: [{
        ...input.operations[0],
        stroke: { ...input.operations[0]!.stroke, text: { kind: "text", value: " ", fontSizePx: 16 } },
      }],
    })).toEqual({ ok: false, reason: "Invalid annotation stroke." });
  });

  it("accepts polylines, polygons and measurements the database accepts", () => {
    const create = (strokeValue: Record<string, unknown>) =>
      normalizeAnnotationMutation({
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [{
          type: "create",
          annotationId: ANNOTATION_ID,
          floorId: FLOOR_ID,
          pageIndex: 0,
          kind: "pen",
          stroke: { color: "#111111", opacity: 1, widthPx: 2, ...strokeValue },
        }],
      });
    const run = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.4, yPct: 0.1 },
      { xPct: 0.4, yPct: 0.5 },
    ];
    const ring = [...run, run[0]!];
    const flat = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const line = run.slice(0, 2);
    const geometry = (points: typeof run) => ({ type: "centerline", segments: [points] });
    const scale = { ptPerUnit: 18, unit: "ft", label: '1/4" = 1\'' };

    expect(create({ points: run, geometry: geometry(run), shape: { kind: "polyline" } }).ok).toBe(true);
    expect(create({ points: ring, geometry: geometry(ring), shape: { kind: "polygon" } }).ok).toBe(true);
    // Open, flat or two-corner polygons are refused, as in the database.
    expect(create({ points: run, geometry: geometry(run), shape: { kind: "polygon" } }).ok).toBe(false);
    expect(create({ points: flat, geometry: geometry(flat), shape: { kind: "polygon" } }).ok).toBe(false);

    const measured = create({
      points: line,
      geometry: geometry(line),
      shape: { kind: "line" },
      measure: { kind: "length", scale },
    });
    expect(measured.ok).toBe(true);
    expect(
      measured.ok && measured.value.operations[0]!.type === "create"
        ? measured.value.operations[0]!.stroke.measure
        : null,
    ).toEqual({ kind: "length", scale });
    expect(create({
      points: ring,
      geometry: geometry(ring),
      shape: { kind: "polygon" },
      measure: { kind: "area", scale },
    }).ok).toBe(true);
    // Length on a polygon, a measure on plain ink and a bad unit are refused.
    expect(create({
      points: ring,
      geometry: geometry(ring),
      shape: { kind: "polygon" },
      measure: { kind: "length", scale },
    }).ok).toBe(false);
    expect(create({ points: line, geometry: geometry(line), measure: { kind: "length", scale } }).ok).toBe(false);
    expect(create({
      points: line,
      geometry: geometry(line),
      shape: { kind: "line" },
      measure: { kind: "length", scale: { ...scale, unit: "mi" } },
    }).ok).toBe(false);
  });

  it("normalizes deterministic create and restore operations", () => {
    const shapeStroke = {
      ...stroke,
      shape: { kind: "line" },
      geometry: { type: "centerline", segments: [stroke.points] },
    };
    const result = normalizeAnnotationMutation({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: MUTATION_ID,
      operations: [
        {
          type: "create",
          annotationId: ANNOTATION_ID,
          floorId: FLOOR_ID,
          pageIndex: 2,
          kind: "pen",
          stroke: shapeStroke,
        },
        {
          type: "restore",
          annotationId: "55555555-5555-4555-8555-555555555555",
          expectedRevision: 4,
        },
      ],
    });

    expect(result).toEqual({
      ok: true,
      value: {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "create",
            annotationId: ANNOTATION_ID,
            floorId: FLOOR_ID,
            pageIndex: 2,
            kind: "pen",
            stroke: shapeStroke,
          },
          {
            type: "restore",
            annotationId: "55555555-5555-4555-8555-555555555555",
            expectedRevision: 4,
          },
        ],
      },
    });
  });

  it("accepts safe integer boundaries and rejects Postgres int4 overflow", () => {
    expect(
      normalizeAnnotationMutation({
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "create",
            annotationId: ANNOTATION_ID,
            floorId: null,
            pageIndex: ANNOTATION_MUTATION_LIMITS.maxPageIndex,
            kind: "pen",
            stroke,
          },
        ],
      }),
    ).toMatchObject({ ok: true });
    expect(
      normalizeAnnotationMutation({
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "create",
            annotationId: ANNOTATION_ID,
            floorId: null,
            pageIndex: ANNOTATION_MUTATION_LIMITS.maxPageIndex + 1,
            kind: "pen",
            stroke,
          },
        ],
      }),
    ).toMatchObject({ ok: false });
    expect(
      normalizeAnnotationMutation(
        mutation([
          {
            type: "restore",
            annotationId: ANNOTATION_ID,
            expectedRevision: ANNOTATION_MUTATION_LIMITS.maxExpectedRevision,
          },
        ]),
      ),
    ).toMatchObject({ ok: true });
    expect(
      normalizeAnnotationMutation(
        mutation([
          {
            type: "restore",
            annotationId: ANNOTATION_ID,
            expectedRevision: ANNOTATION_MUTATION_LIMITS.maxRevision,
          },
        ]),
      ),
    ).toMatchObject({ ok: false });
  });

  it("canonicalizes uppercase UUIDs before duplicate detection and result parsing", () => {
    const uppercase = normalizeAnnotationMutation({
      walkthroughId: WALKTHROUGH_ID.toUpperCase(),
      mutationId: MUTATION_ID.toUpperCase(),
      operations: [
        {
          type: "create",
          annotationId: ANNOTATION_ID.toUpperCase(),
          floorId: FLOOR_ID.toUpperCase(),
          pageIndex: 0,
          kind: "pen",
          stroke,
        },
      ],
    });
    expect(uppercase).toMatchObject({
      ok: true,
      value: {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [{ annotationId: ANNOTATION_ID, floorId: FLOOR_ID }],
      },
    });
    expect(
      normalizeAnnotationMutation(
        mutation([
          { type: "delete", annotationId: ANNOTATION_ID, expectedRevision: 1 },
          {
            type: "restore",
            annotationId: ANNOTATION_ID.toUpperCase(),
            expectedRevision: 2,
          },
        ]),
      ),
    ).toMatchObject({ ok: false });
  });

  it.each([
    [
      "line",
      { kind: "line" },
      [
        [
          { xPct: 0.1, yPct: 0.2 },
          { xPct: 0.3, yPct: 0.4 },
        ],
      ],
    ],
    [
      "arrow",
      { kind: "arrow" },
      [
        [
          { xPct: 0.1, yPct: 0.2 },
          { xPct: 0.8, yPct: 0.7 },
        ],
        [
          { xPct: 0.7, yPct: 0.6 },
          { xPct: 0.8, yPct: 0.7 },
          { xPct: 0.7, yPct: 0.8 },
        ],
      ],
    ],
    [
      "rect",
      { kind: "rect" },
      [
        [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.8, yPct: 0.1 },
          { xPct: 0.8, yPct: 0.7 },
          { xPct: 0.1, yPct: 0.7 },
          { xPct: 0.1, yPct: 0.1 },
        ],
      ],
    ],
    [
      "ellipse",
      { kind: "ellipse" },
      [
        [
          { xPct: 0.5, yPct: 0.1 },
          { xPct: 0.9, yPct: 0.5 },
          { xPct: 0.5, yPct: 0.9 },
          { xPct: 0.1, yPct: 0.5 },
          { xPct: 0.5, yPct: 0.1 },
        ],
      ],
    ],
  ])(
    "accepts and preserves a structurally valid %s marker",
    (_label, shape, segments) => {
      const result = normalizeAnnotationMutation(
        mutation([
          update(1, {
            ...stroke,
            points: segments[0],
            geometry: { type: "centerline", segments },
            shape,
          }),
        ]),
      );
      expect(result).toMatchObject({
        ok: true,
        value: { operations: [{ stroke: { shape } }] },
      });
    },
  );

  it("reconstructs the optional shape marker as plain canonical data", () => {
    const shape = Object.freeze({ kind: "line" as const });
    const result = normalizeAnnotationMutation(
      mutation([
        update(1, {
          ...stroke,
          geometry: { type: "centerline", segments: [stroke.points] },
          shape,
        }),
      ]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const operation = result.value.operations[0];
    if (!operation || operation.type !== "update") return;
    expect(operation.stroke.shape).toEqual({ kind: "line" });
    expect(operation.stroke.shape).not.toBe(shape);
    expect(Object.getPrototypeOf(operation.stroke.shape)).toBe(
      Object.prototype,
    );
  });

  it.each([
    [
      "line outline",
      { kind: "line" },
      {
        type: "outline",
        polygons: [[stroke.points.concat({ xPct: 0.5, yPct: 0.8 })]],
      },
    ],
    [
      "line topology",
      { kind: "line" },
      { type: "centerline", segments: [[stroke.points[0]]] },
    ],
    [
      "arrow topology",
      { kind: "arrow" },
      { type: "centerline", segments: [stroke.points] },
    ],
    [
      "rect topology",
      { kind: "rect" },
      { type: "centerline", segments: [[...stroke.points, stroke.points[0]]] },
    ],
    [
      "ellipse topology",
      { kind: "ellipse" },
      {
        type: "centerline",
        segments: [[stroke.points[0], stroke.points[1], stroke.points[0]]],
      },
    ],
    [
      "unknown kind",
      { kind: "triangle" },
      { type: "centerline", segments: [stroke.points] },
    ],
    [
      "shape extra key",
      { kind: "line", extra: true },
      { type: "centerline", segments: [stroke.points] },
    ],
  ])("rejects malformed shape geometry: %s", (_label, shape, geometry) => {
    expect(
      normalizeAnnotationMutation(
        mutation([update(1, { ...stroke, geometry, shape })]),
      ),
    ).toMatchObject({ ok: false });
  });

  it("keeps a text box's format and refuses one the database would refuse", () => {
    const box = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const withFormat = (format: unknown) =>
      normalizeAnnotationMutation(
        mutation([
          update(1, {
            ...stroke,
            points: box,
            geometry: { type: "centerline", segments: [box] },
            text: { kind: "text", value: "Hello", fontSizePx: 16, format },
          }),
        ]),
      );
    const ok = withFormat({ bold: true, textAlign: "center" });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      const operation = ok.value.operations[0];
      expect(operation?.type === "update" && operation.stroke.text).toEqual({
        kind: "text",
        value: "Hello",
        fontSizePx: 16,
        format: { bold: true, textAlign: "center" },
      });
    }
    const empty = withFormat({});
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      const operation = empty.value.operations[0];
      expect(operation?.type === "update" && operation.stroke.text?.format).toBeUndefined();
    }
    expect(withFormat({ bold: 1 })).toMatchObject({ ok: false });
    expect(withFormat({ size: 3 })).toMatchObject({ ok: false });
  });

  it("accepts a fill on closed shapes only and drops a 'none' fill", () => {
    const ring = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.3 },
      { xPct: 0.1, yPct: 0.3 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const closed = (shape: Record<string, unknown>) =>
      normalizeAnnotationMutation(
        mutation([
          update(1, {
            ...stroke,
            points: ring,
            geometry: { type: "centerline", segments: [ring] },
            shape,
          }),
        ]),
      );
    const filled = closed({ kind: "rect", fillColor: "#ff0000", fillOpacity: 0.3 });
    expect(filled.ok).toBe(true);
    if (filled.ok) {
      const operation = filled.value.operations[0];
      expect(operation?.type === "update" && operation.stroke.shape).toEqual({
        kind: "rect",
        fillColor: "#ff0000",
        fillOpacity: 0.3,
      });
    }
    const cleared = closed({ kind: "polygon", fillColor: "none", fillOpacity: 0.3 });
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      const operation = cleared.value.operations[0];
      expect(operation?.type === "update" && operation.stroke.shape).toEqual({ kind: "polygon" });
    }
    expect(closed({ kind: "rect", fillColor: "red" })).toMatchObject({ ok: false });
    expect(closed({ kind: "rect", fillColor: "#ff0000", fillOpacity: 2 })).toMatchObject({ ok: false });
    expect(
      normalizeAnnotationMutation(
        mutation([
          update(1, {
            ...stroke,
            geometry: { type: "centerline", segments: [stroke.points] },
            shape: { kind: "line", fillColor: "#ff0000" },
          }),
        ]),
      ),
    ).toMatchObject({ ok: false });
  });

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
          {
            stroke: {
              geometry: { type: "outline", polygons: [[outer, hole]] },
            },
          },
        ],
      },
    });
  });

  it.each([
    ["missing payload", null],
    [
      "bad mutation id",
      { walkthroughId: WALKTHROUGH_ID, mutationId: "bad", operations: [] },
    ],
    [
      "empty batch",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [],
      },
    ],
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
    [
      "create without deterministic id",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          { type: "create", floorId: null, pageIndex: 0, kind: "pen", stroke },
        ],
      },
    ],
    [
      "create with invalid location",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "create",
            annotationId: ANNOTATION_ID,
            floorId: "bad",
            pageIndex: -1,
            kind: "pen",
            stroke,
          },
        ],
      },
    ],
    [
      "restore with create fields",
      {
        walkthroughId: WALKTHROUGH_ID,
        mutationId: MUTATION_ID,
        operations: [
          {
            type: "restore",
            annotationId: ANNOTATION_ID,
            expectedRevision: 1,
            stroke,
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
          polygons: [
            [
              [
                { xPct: 0.1, yPct: 0.1 },
                { xPct: 0.1, yPct: 0.1 },
                { xPct: 0.2, yPct: 0.2 },
              ],
            ],
          ],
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
    expect(
      normalizeAnnotationMutation(
        mutation([update(1, centerlineSegments(64))]),
      ),
    ).toMatchObject({
      ok: true,
    });
    expect(
      normalizeAnnotationMutation(
        mutation([update(1, centerlineSegments(65))]),
      ),
    ).toMatchObject({
      ok: false,
    });

    expect(
      normalizeAnnotationMutation(
        mutation([update(1, outlineStroke([1, ...Array(31).fill(1)]))]),
      ),
    ).toMatchObject({
      ok: true,
    });
    expect(
      normalizeAnnotationMutation(
        mutation([update(1, outlineStroke(Array(33).fill(1)))]),
      ),
    ).toMatchObject({
      ok: false,
    });

    expect(
      normalizeAnnotationMutation(mutation([update(1, outlineStroke([32]))])),
    ).toMatchObject({
      ok: true,
    });
    expect(
      normalizeAnnotationMutation(mutation([update(1, outlineStroke([33]))])),
    ).toMatchObject({
      ok: false,
    });
    expect(
      normalizeAnnotationMutation(
        mutation([update(1, outlineStroke([32, 32, 32, 32]))]),
      ),
    ).toMatchObject({
      ok: true,
    });
    expect(
      normalizeAnnotationMutation(
        mutation([update(1, outlineStroke([32, 32, 32, 32, 1]))]),
      ),
    ).toMatchObject({
      ok: false,
    });

    const exactPointLimit = mutation([
      update(1, centerlinePoints(10_000, { xPct: 0, yPct: 0 })),
      update(2, centerlinePoints(10_000, { xPct: 0, yPct: 0 })),
    ]);
    expect(encodedBytes(exactPointLimit)).toBeLessThan(
      ANNOTATION_MUTATION_LIMITS.maxJsonBytes,
    );
    expect(normalizeAnnotationMutation(exactPointLimit)).toMatchObject({
      ok: true,
    });
    expect(
      normalizeAnnotationMutation(
        mutation([
          ...exactPointLimit.operations,
          update(3, centerlinePoints(1, { xPct: 0, yPct: 0 })),
        ]),
      ),
    ).toMatchObject({ ok: false });

    const longPoint = { xPct: 0.12345678901234568, yPct: 0.8765432109876543 };
    const oversizedJson = mutation([
      update(1, centerlinePoints(10_000, longPoint)),
      update(2, centerlinePoints(10_000, longPoint)),
    ]);
    expect(encodedBytes(oversizedJson)).toBeGreaterThan(
      ANNOTATION_MUTATION_LIMITS.maxJsonBytes,
    );
    expect(normalizeAnnotationMutation(oversizedJson)).toMatchObject({
      ok: false,
    });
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

  it("accepts authoritative create and restore rows in request order", () => {
    const restoreId = "55555555-5555-4555-8555-555555555555";
    const normalized = normalizeAnnotationMutation({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: MUTATION_ID,
      operations: [
        {
          type: "create",
          annotationId: ANNOTATION_ID,
          floorId: null,
          pageIndex: 0,
          kind: "highlighter",
          stroke,
        },
        { type: "restore", annotationId: restoreId, expectedRevision: 7 },
      ],
    });
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;
    const canonicalStroke = normalized.value.operations[0];
    if (!canonicalStroke || canonicalStroke.type !== "create") return;
    const timestamp = "2026-07-14T16:00:00.000Z";
    const restoredStroke = {
      ...canonicalStroke.stroke,
      color: "#abcdef",
      shape: { kind: "line" as const },
    };
    const result = parseAnnotationMutationResult(normalized.value, {
      mutationId: MUTATION_ID,
      annotations: [
        {
          id: ANNOTATION_ID,
          revision: 1,
          updatedAt: timestamp,
          deletedAt: null,
          stroke: canonicalStroke.stroke,
        },
        {
          id: restoreId,
          revision: 8,
          updatedAt: timestamp,
          deletedAt: null,
          stroke: restoredStroke,
        },
      ],
    });
    expect(result).toMatchObject({
      ok: true,
      annotations: [
        { id: ANNOTATION_ID, revision: 1, stroke: canonicalStroke.stroke },
        { id: restoreId, revision: 8, stroke: restoredStroke },
      ],
    });

    expect(
      parseAnnotationMutationResult(normalized.value, {
        mutationId: MUTATION_ID,
        annotations: [
          {
            id: restoreId,
            revision: 8,
            updatedAt: timestamp,
            deletedAt: null,
            stroke: restoredStroke,
          },
          {
            id: ANNOTATION_ID,
            revision: 1,
            updatedAt: timestamp,
            deletedAt: null,
            stroke: canonicalStroke.stroke,
          },
        ],
      }),
    ).toEqual({ ok: false, reason: "Save failed." });
  });

  it("requires create revision one and a live restore result", () => {
    const createMutation = normalizeAnnotationMutation({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: MUTATION_ID,
      operations: [
        {
          type: "create",
          annotationId: ANNOTATION_ID,
          floorId: null,
          pageIndex: 0,
          kind: "pen",
          stroke,
        },
      ],
    });
    expect(createMutation.ok).toBe(true);
    if (!createMutation.ok) return;
    const operation = createMutation.value.operations[0];
    if (!operation || operation.type !== "create") return;
    const row = {
      id: ANNOTATION_ID,
      revision: 2,
      updatedAt: "2026-07-14T16:00:00.000Z",
      deletedAt: null,
      stroke: operation.stroke,
    };
    expect(
      parseAnnotationMutationResult(createMutation.value, {
        mutationId: MUTATION_ID,
        annotations: [row],
      }),
    ).toEqual({ ok: false, reason: "Save failed." });

    const restoreMutation = normalizeAnnotationMutation(
      mutation([
        { type: "restore", annotationId: ANNOTATION_ID, expectedRevision: 2 },
      ]),
    );
    expect(restoreMutation.ok).toBe(true);
    if (!restoreMutation.ok) return;
    expect(
      parseAnnotationMutationResult(restoreMutation.value, {
        mutationId: MUTATION_ID,
        annotations: [
          { ...row, revision: 3, deletedAt: "2026-07-14T16:00:00.000Z" },
        ],
      }),
    ).toEqual({ ok: false, reason: "Save failed." });
  });

  it("accepts a saved text box whose settings come back in the database's key order", () => {
    const format = { italic: true, bold: true, borderColor: "#1515d9", lineStyle: "dashed" };
    const box = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    const boxed = {
      ...stroke,
      points: box,
      geometry: { type: "centerline", segments: [box] },
      text: { kind: "text", value: "Dashed", fontSizePx: 24, format },
    };
    const normalized = normalizeAnnotationMutation(
      mutation([
        {
          type: "create",
          annotationId: ANNOTATION_ID,
          floorId: null,
          pageIndex: 0,
          kind: "pen",
          stroke: boxed,
        },
      ]),
    );
    expect(normalized).toMatchObject({ ok: true });
    if (!normalized.ok) return;
    const operation = normalized.value.operations[0];
    if (!operation || operation.type !== "create") return;
    // jsonb keeps shorter keys first, then by letter.
    const jsonbOrder = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(jsonbOrder)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value)
                .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
                .map(([key, inner]) => [key, jsonbOrder(inner)]),
            )
          : value;
    const answer = (saved: unknown) =>
      parseAnnotationMutationResult(normalized.value, {
        mutationId: MUTATION_ID,
        annotations: [
          {
            id: ANNOTATION_ID,
            revision: 1,
            updatedAt: "2026-07-14T16:00:00.000Z",
            deletedAt: null,
            stroke: saved,
          },
        ],
      });
    expect(answer(jsonbOrder(operation.stroke))).toMatchObject({ ok: true });
    // Another value is still a failed save.
    expect(
      answer({
        ...operation.stroke,
        text: { ...operation.stroke.text, format: { ...format, bold: false } },
      }),
    ).toEqual({ ok: false, reason: "Save failed." });
  });

  it("normalizes a valid legacy tombstone stroke returned by restore", () => {
    const normalized = normalizeAnnotationMutation(
      mutation([
        { type: "restore", annotationId: ANNOTATION_ID, expectedRevision: 1 },
      ]),
    );
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;
    const result = parseAnnotationMutationResult(normalized.value, {
      mutationId: MUTATION_ID,
      annotations: [
        {
          id: ANNOTATION_ID,
          revision: 2,
          updatedAt: "2026-07-14T16:00:00.000Z",
          deletedAt: null,
          stroke,
        },
      ],
    });
    expect(result).toMatchObject({
      ok: true,
      annotations: [
        {
          stroke: {
            ...stroke,
            geometry: { type: "centerline", segments: [stroke.points] },
          },
        },
      ],
    });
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
  const remainder = Array.from(
    { length: Math.max(pointCount - 1, 0) },
    () => point,
  );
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
