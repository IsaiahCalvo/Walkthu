// martinez-polygon-clipping ships no TypeScript types (plain JS package).
// Geometry convention (GeoJSON-style): Ring = closed Position[] (first ==
// last), Polygon = Ring[] (outer ring + holes), MultiPolygon = Polygon[].
// Boolean ops accept Polygon or MultiPolygon on either side and always
// return a MultiPolygon (or null/empty array when the result is empty).
declare module "martinez-polygon-clipping" {
  export type Position = number[];
  export type Ring = Position[];
  export type Polygon = Ring[];
  export type MultiPolygon = Polygon[];
  export type Geometry = Polygon | MultiPolygon;

  export function union(subject: Geometry, clipping: Geometry): MultiPolygon | null;
  export function diff(subject: Geometry, clipping: Geometry): MultiPolygon | null;
  export function intersection(
    subject: Geometry,
    clipping: Geometry,
  ): MultiPolygon | null;
  export function xor(subject: Geometry, clipping: Geometry): MultiPolygon | null;
}
