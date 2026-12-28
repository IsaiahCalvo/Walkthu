import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";

export type MarkupSpot = { x: number; y: number };
export type MarkupBox = MarkupSpot & { width: number; height: number };

/** One drawn mark in a job file. Plot reads shape, points, text and color; Survey reads the rest too. */
export type WalkMarkup = {
  kind: "markup";
  id: string;
  pageId: string;
  shape:
    | "line" | "arrow" | "polyline" | "polygon" | "pen" | "rectangle" | "ellipse" | "cloud" | "text" | "callout"
    | "highlight" | "underline" | "strikeout" | "squiggly" | "redact" | "link" | "counter" | "image";
  points: MarkupSpot[];
  text?: string;
  color?: string;
  author?: string;
  createdAt: string;
  subject?: string;
  note?: string;
  groupId?: string;
  locked?: boolean;
  rotationDeg?: number;
  outline?: string;
  box?: MarkupSpot[];
  boxes?: MarkupBox[];
  /** Each box's corners from the words' own top left round, for words that don't read level. */
  quads?: MarkupSpot[][];
  rings?: MarkupSpot[][];
  style?: Record<string, unknown>;
  measure?: Record<string, unknown>;
  counter?: Record<string, unknown>;
  image?: Record<string, unknown>;
  audio?: Record<string, unknown>;
  link?: { kind: "url"; href: string } | { kind: "page"; pageId: string } | { kind: "area"; pageId: string; rect: MarkupBox };
};

type DrawnMark = {
  id: string;
  kind?: string;
  stroke: CanonicalAnnotationStroke;
  created_at: string;
  author?: string;
};

export function isRedactionStroke(stroke: CanonicalAnnotationStroke | null | undefined): boolean;
/** A spot on the page as Walkthru keeps it, as the job file counts it: from the page with no turn at all. */
export function uprightSpot(spot: MarkupSpot, turn?: number): MarkupSpot;
export function walkMarkups(
  mark: DrawnMark,
  where: {
    pageId: string;
    pageIdOf?: (floorId: string, pageIndex: number) => string | undefined;
    turnOf?: (pageId: string) => number;
  },
): WalkMarkup[];
export function takeRedactions(markups: readonly WalkMarkup[]): {
  kept: WalkMarkup[];
  boxes: Map<string, MarkupBox[]>;
  covered: number;
};
