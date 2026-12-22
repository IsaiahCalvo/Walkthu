/** The part of clipper-lib 6.4.2 that lib/markup-geometry/polygon-clip.ts uses. */
declare module "clipper-lib" {
  export type IntPoint = { X: number; Y: number };
  export type Path = IntPoint[];
  export type ExPolygon = { outer: Path; holes: Path[] };

  type PolyTree = { readonly polyTree: unique symbol };

  interface Clipper {
    AddPaths(paths: Path[], polyType: number, closed: boolean): boolean;
    Execute(clipType: number, solution: PolyTree, subjectFill: number, clipFill: number): boolean;
  }

  interface ClipperOffset {
    AddPath(path: Path, joinType: number, endType: number): void;
    Execute(solution: PolyTree, delta: number): void;
  }

  const ClipperLib: {
    Clipper: {
      new (): Clipper;
      Area(path: Path): number;
    };
    ClipperOffset: new (miterLimit: number, arcTolerance: number) => ClipperOffset;
    PolyTree: new () => PolyTree;
    JS: { PolyTreeToExPolygons(tree: PolyTree): ExPolygon[] };
    ClipType: { ctIntersection: number; ctUnion: number; ctDifference: number };
    PolyType: { ptSubject: number; ptClip: number };
    PolyFillType: { pftEvenOdd: number; pftNonZero: number };
    JoinType: { jtRound: number };
    EndType: { etOpenRound: number };
  };
  export default ClipperLib;
}
