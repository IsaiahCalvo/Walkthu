import ClipperLib, { type Path } from "clipper-lib";

// Cutting and joining filled shapes, on clipper-lib 6.4.2 (Boost licence).
// It works on whole numbers, so shapes that share an edge or a corner, which
// every pen stroke is made of, neither hang nor come back in pieces. The
// library before it (martinez) did both on an ordinary pen loop.

export type Position = [number, number];
export type Ring = Position[];
/** The outer ring first, then its holes. Rings are closed. */
export type Polygon = Ring[];
export type MultiPolygon = Polygon[];

/** Whole units in one pixel. A page of 40,000 px still fits the fast path. */
const UNITS = 1_000;
/** How far a round end may sit off a true circle, in px. */
const ROUND_TOLERANCE_PX = 0.05;
/** Specks a cut leaves behind that nobody can see, in px². */
const MIN_RING_AREA_PX2 = 1e-3;

const { ctIntersection, ctUnion, ctDifference } = ClipperLib.ClipType;
const { ptSubject, ptClip } = ClipperLib.PolyType;
const { pftEvenOdd, pftNonZero } = ClipperLib.PolyFillType;

type Fill = "nonzero" | "evenodd";

/** One shape from many, however they overlap. */
export function unionPolygons(shape: MultiPolygon, fill: Fill = "nonzero"): MultiPolygon {
  return run(ctUnion, shape, null, fill);
}

/** The part of `shape` inside `area`. */
export function intersectPolygons(shape: MultiPolygon, area: MultiPolygon, fill: Fill = "nonzero"): MultiPolygon {
  return run(ctIntersection, shape, area, fill);
}

/** `shape` without `cut`. */
export function subtractPolygons(shape: MultiPolygon, cut: MultiPolygon, fill: Fill = "nonzero"): MultiPolygon {
  return run(ctDifference, shape, cut, fill);
}

/** The ink of a line drawn with a round tip: round ends, round corners. */
export function roundLinePolygons(
  points: ReadonlyArray<{ x: number; y: number }>,
  radius: number,
  tolerancePx = ROUND_TOLERANCE_PX,
): MultiPolygon {
  if (points.length === 0 || !(radius > 0)) return [];
  const offset = new ClipperLib.ClipperOffset(2, tolerancePx * UNITS);
  offset.AddPath(
    points.map((point) => toUnits(point.x, point.y)),
    ClipperLib.JoinType.jtRound,
    ClipperLib.EndType.etOpenRound,
  );
  const tree = new ClipperLib.PolyTree();
  offset.Execute(tree, radius * UNITS);
  return fromTree(tree);
}

function run(type: number, shape: MultiPolygon, other: MultiPolygon | null, fill: Fill): MultiPolygon {
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(toPaths(shape), ptSubject, true);
  if (other) clipper.AddPaths(toPaths(other), ptClip, true);
  const tree = new ClipperLib.PolyTree();
  const done = clipper.Execute(type, tree, fill === "evenodd" ? pftEvenOdd : pftNonZero, pftNonZero);
  if (!done) throw new Error("Polygon clipping failed.");
  return fromTree(tree);
}

/** Outer rings one way round and holes the other, as the nonzero rule needs. */
function toPaths(shape: MultiPolygon): Path[] {
  return shape.flatMap((polygon) =>
    polygon.map((ring, index) => {
      const path = ring.map(([x, y]) => toUnits(x, y));
      const outward = ClipperLib.Clipper.Area(path) >= 0;
      return outward === (index === 0) ? path : path.reverse();
    }),
  );
}

function fromTree(tree: InstanceType<typeof ClipperLib.PolyTree>): MultiPolygon {
  const smallest = MIN_RING_AREA_PX2 * UNITS * UNITS;
  const visible = (path: Path) => Math.abs(ClipperLib.Clipper.Area(path)) >= smallest;
  return ClipperLib.JS.PolyTreeToExPolygons(tree)
    .filter(({ outer }) => visible(outer))
    .map(({ outer, holes }) => [outer, ...holes.filter(visible)].map(toRing));
}

function toUnits(x: number, y: number) {
  return { X: Math.round(x * UNITS), Y: Math.round(y * UNITS) };
}

function toRing(path: Path): Ring {
  const ring = path.map(({ X, Y }): Position => [X / UNITS, Y / UNITS]);
  const first = ring[0];
  if (first) ring.push([first[0], first[1]]);
  return ring;
}
