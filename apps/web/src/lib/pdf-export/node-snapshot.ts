import { noteToPlainText } from "@/lib/node-list-export";
import type {
  ExportAnnotation,
  ExportAnnotationsByPage,
  ExportCircle,
  ExportText,
} from "./export-annotation";
import { PdfExportError, throwIfPdfExportAborted } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";
import {
  createPdfExportSnapshotByteBudget,
  type PdfExportSnapshotByteBudget,
} from "./snapshot-budget";
import {
  fetchBoundedPdfSnapshotRows,
  type PdfExportSnapshotTransport,
} from "./snapshot-stream";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** The ring a Node with no Category wears on the page. */
const DEFAULT_NODE_COLOR = "#E07A5E";

import type { ExportNodePhoto } from "@/lib/node-photo-export";

export type FloorExportNodeRecord = {
  id: string;
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  title: string;
  xPct: number;
  yPct: number;
  categoryName: string | null;
  color: string;
  building: string | null;
  wing: string | null;
  floorLabel: string | null;
  location: string | null;
  note?: string;
  /** Photos for the notes pages, added in the browser after the snapshot (#844). */
  photos?: ExportNodePhoto[];
  /** Photos the Node has that the file leaves out. */
  photosLeftOut?: number;
};

type RawNodeTypeRow = {
  id?: unknown;
  name?: unknown;
  color?: unknown;
  fill_color?: unknown;
};

type RawPageLocationRow = {
  floor_id?: unknown;
  page_index?: unknown;
  building?: unknown;
  wing?: unknown;
  floor_label?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    return [
      Number.parseInt(clean[0]! + clean[0]!, 16),
      Number.parseInt(clean[1]! + clean[1]!, 16),
      Number.parseInt(clean[2]! + clean[2]!, 16),
    ];
  }
  if (clean.length === 6) {
    return [
      Number.parseInt(clean.slice(0, 2), 16),
      Number.parseInt(clean.slice(2, 4), 16),
      Number.parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function isNearWhiteHex(hex: string): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  return rgb[0] >= 240 && rgb[1] >= 240 && rgb[2] >= 240;
}

export function normalizeColor(stroke: unknown, fill: unknown): string {
  // node_types.color holds the visible category hue; fill_color is often
  // #ffffff (white interior of the badge). Prefer a non-white hue so exported
  // pins are never baked white-on-white against the floor plan (#435).
  for (const candidate of [stroke, fill]) {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (HEX_COLOR.test(trimmed) && !isNearWhiteHex(trimmed)) {
        return trimmed;
      }
    }
  }
  return DEFAULT_NODE_COLOR;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

async function fetchOptionalRows({
  url,
  transport,
  signal,
  byteBudget,
  failureMessage,
}: {
  url: URL;
  transport: PdfExportSnapshotTransport;
  signal: AbortSignal;
  byteBudget: PdfExportSnapshotByteBudget;
  failureMessage: string;
}): Promise<unknown[]> {
  try {
    return await fetchBoundedPdfSnapshotRows({
      url,
      accessToken: transport.accessToken,
      publishableKey: transport.publishableKey,
      dbSchema: transport.dbSchema,
      signal,
      byteBudget,
      fetchImpl: transport.fetchImpl,
      failureMessage,
    });
  } catch (caught) {
    if (signal.aborted) throw caught;
    return [];
  }
}

export async function fetchConfirmedFloorNodeSnapshot({
  transport,
  walkthroughId,
  floorId,
  signal,
  byteBudget,
  includeNotes = false,
  knownCategories = [],
}: {
  transport: PdfExportSnapshotTransport;
  walkthroughId: string;
  floorId: string;
  signal: AbortSignal;
  byteBudget?: PdfExportSnapshotByteBudget;
  includeNotes?: boolean;
  /** The open walk's Categories: a guest can't read the owner's from the database. */
  knownCategories?: readonly RawNodeTypeRow[];
}): Promise<FloorExportNodeRecord[]> {
  if (!isUuid(walkthroughId) || !isUuid(floorId)) {
    throw new PdfExportError("The active PDF identity is invalid.");
  }
  throwIfPdfExportAborted(signal);

  const activeBudget = byteBudget ?? createPdfExportSnapshotByteBudget();
  const buildNodesUrl = (select: string) => {
    const url = new URL("/rest/v1/nodes", transport.supabaseUrl);
    url.searchParams.set("select", select);
    url.searchParams.set("walkthrough_id", `eq.${walkthroughId}`);
    url.searchParams.set("floor_id", `eq.${floorId}`);
    url.searchParams.set("deleted_at", "is.null");
    url.searchParams.set("order", "created_at.asc");
    url.searchParams.set("limit", String(PDF_EXPORT_LIMITS.maxAnnotations + 1));
    return url;
  };

  let data: unknown[];
  try {
    data = await fetchBoundedPdfSnapshotRows({
      url: buildNodesUrl(
        "id,walkthrough_id,floor_id,node_type_id,title,page_index,x_pct,y_pct,building,wing,floor_label,location",
      ),
      accessToken: transport.accessToken,
      publishableKey: transport.publishableKey,
      dbSchema: transport.dbSchema,
      signal,
      byteBudget: activeBudget,
      fetchImpl: transport.fetchImpl,
      failureMessage: "Could not load nodes for this PDF.",
    });
  } catch (caught) {
    if (signal.aborted) throw caught;
    // Older schemas without suite columns still export base node pins and titles.
    data = await fetchOptionalRows({
      url: buildNodesUrl("id,walkthrough_id,floor_id,node_type_id,title,page_index,x_pct,y_pct"),
      transport,
      signal,
      byteBudget: activeBudget,
      failureMessage: "Could not load nodes for this PDF.",
    });
  }
  throwIfPdfExportAborted(signal);
  if (data.length === 0) return [];

  const nodeTypesUrl = new URL("/rest/v1/node_types", transport.supabaseUrl);
  nodeTypesUrl.searchParams.set("select", "id,name,color,fill_color");
  nodeTypesUrl.searchParams.set("deleted_at", "is.null");
  nodeTypesUrl.searchParams.set("or", `(walkthrough_id.eq.${walkthroughId},walkthrough_id.is.null)`);

  const pageLocationsUrl = new URL("/rest/v1/page_locations", transport.supabaseUrl);
  pageLocationsUrl.searchParams.set("select", "floor_id,page_index,building,wing,floor_label");
  pageLocationsUrl.searchParams.set("walkthrough_id", `eq.${walkthroughId}`);
  pageLocationsUrl.searchParams.set("floor_id", `eq.${floorId}`);

  const [nodeTypeRows, pageLocationRows] = await Promise.all([
    fetchOptionalRows({
      url: nodeTypesUrl,
      transport,
      signal,
      byteBudget: activeBudget,
      failureMessage: "Could not load node categories for this PDF.",
    }),
    fetchOptionalRows({
      url: pageLocationsUrl,
      transport,
      signal,
      byteBudget: activeBudget,
      failureMessage: "Could not load page locations for this PDF.",
    }),
  ]);
  throwIfPdfExportAborted(signal);

  const nodeTypeById = new Map<string, { name: string | null; color: string }>();
  for (const row of [...knownCategories, ...nodeTypeRows]) {
    if (!isRecord(row)) continue;
    const typed = row as RawNodeTypeRow;
    if (typeof typed.id !== "string") continue;
    nodeTypeById.set(typed.id.toLowerCase(), {
      name: cleanText(typed.name),
      color: normalizeColor(typed.color, typed.fill_color),
    });
  }

  const pageLocationByIndex = new Map<
    number,
    { building: string | null; wing: string | null; floorLabel: string | null }
  >();
  for (const row of pageLocationRows) {
    if (!isRecord(row)) continue;
    const typed = row as RawPageLocationRow;
    const pageIndex = Number(typed.page_index);
    if (!Number.isInteger(pageIndex) || pageIndex < 0) continue;
    pageLocationByIndex.set(pageIndex, {
      building: cleanText(typed.building),
      wing: cleanText(typed.wing),
      floorLabel: cleanText(typed.floor_label),
    });
  }

  const snapshot: FloorExportNodeRecord[] = [];
  for (const row of data) {
    if (!isRecord(row) || !isUuid(row.id)) continue;
    if (row.walkthrough_id !== walkthroughId || row.floor_id !== floorId) continue;
    const pageIndex = Number(row.page_index);
    const xPct = Number(row.x_pct);
    const yPct = Number(row.y_pct);
    if (
      !Number.isInteger(pageIndex) ||
      pageIndex < 0 ||
      !Number.isFinite(xPct) ||
      !Number.isFinite(yPct)
    ) {
      continue;
    }
    const typeKey = typeof row.node_type_id === "string" ? row.node_type_id.toLowerCase() : null;
    const typeMeta = typeKey ? nodeTypeById.get(typeKey) : undefined;
    const pageLoc = pageLocationByIndex.get(pageIndex);
    snapshot.push({
      id: row.id.toLowerCase(),
      walkthroughId,
      floorId,
      pageIndex,
      title: cleanText(row.title) ?? "Node",
      xPct: clamp(xPct, 0, 1),
      yPct: clamp(yPct, 0, 1),
      categoryName: typeMeta?.name ?? null,
      color: typeMeta?.color ?? DEFAULT_NODE_COLOR,
      building: cleanText(row.building) ?? pageLoc?.building ?? null,
      wing: cleanText(row.wing) ?? pageLoc?.wing ?? null,
      floorLabel: cleanText(row.floor_label) ?? pageLoc?.floorLabel ?? null,
      location: cleanText(row.location),
    });
  }
  if (includeNotes && snapshot.length > 0) {
    const notes = await fetchFloorNodeNotes(transport, walkthroughId, snapshot, signal, activeBudget);
    for (const node of snapshot) {
      const note = notes.get(node.id);
      if (note) node.note = note;
    }
  }
  return snapshot;
}

async function fetchFloorNodeNotes(
  transport: PdfExportSnapshotTransport,
  walkthroughId: string,
  nodes: readonly FloorExportNodeRecord[],
  signal: AbortSignal,
  byteBudget: PdfExportSnapshotByteBudget,
) {
  const notes = new Map<string, string>();
  // A Node note's floor_id can be null. Scope by the actual exported Node
  // IDs, in batches small enough to fit in a PostgREST URL.
  for (let index = 0; index < nodes.length; index += 100) {
    const ids = new Set(nodes.slice(index, index + 100).map((node) => node.id));
    const url = new URL("/rest/v1/notes", transport.supabaseUrl);
    url.searchParams.set("select", "node_id,text");
    url.searchParams.set("walkthrough_id", `eq.${walkthroughId}`);
    url.searchParams.set("node_id", `in.(${[...ids].join(",")})`);
    url.searchParams.set("deleted_at", "is.null");
    url.searchParams.set("order", "updated_at.desc,id.desc");
    const rows = await fetchBoundedPdfSnapshotRows({
      url,
      accessToken: transport.accessToken,
      publishableKey: transport.publishableKey,
      dbSchema: transport.dbSchema,
      signal,
      byteBudget,
      fetchImpl: transport.fetchImpl,
      failureMessage: "Could not load Node notes for this PDF.",
    });
    for (const row of rows) {
      if (!isRecord(row) || typeof row.node_id !== "string" || !ids.has(row.node_id) || notes.has(row.node_id)) continue;
      notes.set(row.node_id, noteToPlainText({ text: typeof row.text === "string" ? row.text : "" }));
    }
  }
  return notes;
}

export function formatNodeExportLabel(node: Pick<
  FloorExportNodeRecord,
  "title" | "categoryName" | "building" | "wing" | "floorLabel" | "location"
>): string {
  const title = node.title.trim() || "Node";
  const category = node.categoryName?.trim() ?? "";
  const titleHasCategory =
    category.length > 0 && title.toLowerCase().includes(category.toLowerCase());
  const firstLine = category && !titleHasCategory ? `${title} (${category})` : title;
  const placeParts = [node.building, node.wing, node.floorLabel, node.location]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean);
  return placeParts.length > 0 ? `${firstLine}\n${placeParts.join(" · ")}` : firstLine;
}

const BADGE_GRAPHEME_RE = /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

function pickCategoryBadgeText(categoryName: string | null): string | undefined {
  const trimmed = (categoryName ?? "").trim();
  if (!trimmed) return undefined;
  const graphemes =
    typeof Intl !== "undefined" && "Segmenter" in Intl
      ? Array.from(
          new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed),
          (part) => part.segment,
        )
      : Array.from(trimmed);
  const picked = graphemes.find((seg) => BADGE_GRAPHEME_RE.test(seg));
  if (!picked) return undefined;
  return /^[a-z]$/i.test(picked) ? picked.toUpperCase() : picked;
}

export function mapFloorNodesToExportAnnotations(
  nodes: ReadonlyArray<FloorExportNodeRecord>,
  floorId: string,
): ExportAnnotationsByPage {
  const byPage: ExportAnnotationsByPage = {};
  const pinRadius = 0.0085;
  const pinDiameter = pinRadius * 2;
  for (const node of nodes) {
    if (node.floorId !== floorId) continue;
    const pageNumber = node.pageIndex + 1;
    if (!Number.isInteger(pageNumber) || pageNumber < 1) continue;

    const badgeText = pickCategoryBadgeText(node.categoryName);
    const pinColor = normalizeColor(node.color, null);

    const pinLeft = clamp(node.xPct - pinRadius, 0.002, 1 - pinDiameter - 0.002);
    const pinTop = clamp(node.yPct - pinRadius, 0.002, 1 - pinDiameter - 0.002);
    const pin: ExportCircle = {
      type: "circle",
      id: `node-pin-${node.id}`,
      leftPct: pinLeft,
      topPct: pinTop,
      widthPct: pinDiameter,
      heightPct: pinDiameter,
      color: pinColor,
      fill: pinColor,
      strokeWidthPx: 2,
      opacity: 0.95,
      pinMarker: {
        center: { xPct: node.xPct, yPct: node.yPct },
        ...(badgeText ? { badgeText } : {}),
      },
    };

    const labelText = formatNodeExportLabel(node);
    const lines = labelText.split("\n");
    const longestLine = Math.max(...lines.map((line) => line.length));
    const widthPct = clamp(0.035 + longestLine * 0.0065, 0.09, 0.32);
    const heightPct = lines.length > 1 ? 0.048 : 0.028;
    const preferRight = pinLeft + pinDiameter + 0.005 + widthPct <= 0.99;
    const labelLeft = preferRight
      ? pinLeft + pinDiameter + 0.005
      : clamp(pinLeft - 0.005 - widthPct, 0.005, 1 - widthPct - 0.005);
    const labelTop = clamp(node.yPct - heightPct / 2, 0.005, 1 - heightPct - 0.005);
    const label: ExportText = {
      type: "text",
      id: `node-label-${node.id}`,
      leftPct: labelLeft,
      topPct: labelTop,
      widthPct,
      heightPct,
      value: labelText,
      fontSizePx: 10,
      color: "#111827",
      opacity: 1,
      callout: false,
      format: {
        bold: true,
        fillColor: "#FFFFFF",
        fillOpacity: 0.95,
        borderColor: pinColor,
        borderWidth: 1,
      },
      nodeLabel: {
        anchor: { xPct: node.xPct, yPct: node.yPct },
        ...(node.note || node.photos?.length || node.photosLeftOut
          ? {
              note: {
                title: node.title,
                text: node.note ?? "",
                ...(node.photos?.length ? { photos: node.photos } : {}),
                ...(node.photosLeftOut ? { photosLeftOut: node.photosLeftOut } : {}),
              },
            }
          : {}),
      },
    };

    (byPage[pageNumber] ??= []).push(pin, label);
  }
  return byPage;
}

export function mergeExportAnnotationsByPage(
  base: ExportAnnotationsByPage,
  extra: ExportAnnotationsByPage,
): ExportAnnotationsByPage {
  const merged: ExportAnnotationsByPage = {};
  const pages = new Set([...Object.keys(base), ...Object.keys(extra)].map(Number));
  for (const page of pages) {
    const combined: ExportAnnotation[] = [
      ...(base[page] ?? []),
      ...(extra[page] ?? []),
    ];
    if (combined.length > 0) merged[page] = combined;
  }
  return merged;
}
