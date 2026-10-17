type Point = { x: number; y: number };
export function calculateCalloutConnection(left: number, top: number, width: number, height: number, knee: Point, tip: Point, borderWidth?: number): { line1Start: Point; line2Start: Point; effectiveKnee: Point; shouldHideLine1: boolean };
export function isPointInsideBox(point: Point, left: number, top: number, right: number, bottom: number): boolean;
export function findClosestBorderPoint(point: Point, left: number, top: number, right: number, bottom: number): Point;
export function calloutDrawnBoxHeight(height: number, fontSize: number): number;
