// What Export PDF and Print need on a public view-only link (KAL-1001). The
// person has no account, so the database answers them nothing: the marks, the
// Nodes and the photos come from the page they are already looking at. With no
// connection a walk kept on this device is read the same way (walk-on-device.ts).

import { fetchFile } from "@/lib/fetch-file";
import { normalizeAnnotationStroke, sortByStackOrder } from "@/lib/annotation-mutation";
import { noteToPlainText } from "@/lib/node-list-export";
import type { NodePhotoClient } from "@/lib/node-photo-export";
import type { MediaRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import type { FloorExportAnnotationRecord } from "./assemble-floor-export";
import { PdfExportError } from "./errors";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import { nodeLook } from "./node-look";
import { normalizeColor, type FloorExportNodeRecord } from "./node-snapshot";

export type SharedLinkData = Pick<
  WalkthroughDetails,
  "id" | "floors" | "nodes" | "nodeTypes" | "nodeNotes" | "nodeMedia" | "walkthroughNotes" | "annotationsByPage" | "importedPdfAnnotationEditsByAssetPage"
>;

export type SharedLinkExportSource = {
  annotations: FloorExportAnnotationRecord[];
  importedEdits: ConfirmedImportedPdfAnnotationEdit[];
  nodes: FloorExportNodeRecord[];
  walkNote: string;
};

/** The link's own address for a plan file; null when the page has none. */
export function sharedPlanUrl(data: SharedLinkData, assetId: string): string | null {
  for (const floor of data.floors) {
    const asset = floor.floor_assets.find((candidate) => candidate.id === assetId);
    if (asset) return asset.signedUrl ?? null;
  }
  return null;
}

export function sharedLinkExportSource(
  data: SharedLinkData,
  target: { floorId: string; assetId: string },
): SharedLinkExportSource {
  const annotations = sortByStackOrder(Object.values(data.annotationsByPage).flat()
    .filter((mark) => mark.floor_id?.toLowerCase() === target.floorId.toLowerCase())
    .map((mark): FloorExportAnnotationRecord => {
      const stroke = normalizeAnnotationStroke(mark.stroke);
      // As the saved copy does (annotation-snapshot.ts): no file is better than one that lacks a mark and doesn't say so.
      if (!stroke.ok) throw new PdfExportError("Confirmed annotations contain unsupported geometry.");
      return { id: mark.id, walkthroughId: data.id, floorId: target.floorId, pageIndex: mark.pageIndex, kind: mark.kind, stroke: stroke.value, revision: mark.revision ?? 1 };
    }));
  const importedEdits = Object.values(data.importedPdfAnnotationEditsByAssetPage ?? {}).flat()
    .filter((edit) => edit.floorId === target.floorId && edit.assetId === target.assetId);
  const types = new Map(data.nodeTypes.map((type) => [type.id, type]));
  const looks = new Map(data.nodeTypes.map((type) => [type.id, nodeLook(type)]));
  const nodes = data.nodes
    .filter((node) => node.floor_id === target.floorId)
    .map((node): FloorExportNodeRecord => {
      const type = node.nodeTypeId ? types.get(node.nodeTypeId) : undefined;
      const look = type && looks.get(type.id);
      const note = noteToPlainText(data.nodeNotes[node.id]);
      return {
        id: node.id,
        walkthroughId: data.id,
        floorId: node.floor_id,
        pageIndex: node.pageIndex,
        title: node.title,
        xPct: node.xPct,
        yPct: node.yPct,
        categoryName: type?.name ?? null,
        color: normalizeColor(type?.color ?? null, type?.fill_color ?? null),
        ...(look ? { look } : {}),
        building: node.building ?? null,
        wing: node.wing ?? null,
        floorLabel: node.floorLabel ?? null,
        location: node.location ?? null,
        ...(note ? { note } : {}),
      };
    });
  return { annotations, importedEdits, nodes, walkNote: noteToPlainText(data.walkthroughNotes ?? undefined) };
}

/** Node photos through the link's own addresses, for lib/node-photo-export.ts. */
export function sharedLinkPhotoClient(data: SharedLinkData, fetcher: (url: string) => Promise<Response> = (url) => fetchFile(url)): NodePhotoClient {
  const photos = Object.values(data.nodeMedia).flat().filter((media) => media.signedUrl);
  const urls = new Map(photos.map((media) => [media.storage_path, media.signedUrl!]));
  return photoClientOf(photos, async (path) => {
    const url = urls.get(path);
    const response = url ? await fetcher(url) : null;
    return response?.ok ? response.blob() : null;
  });
}

/** Photos that are already at hand, read the way lib/node-photo-export.ts reads the database's. */
export function photoClientOf(media: readonly MediaRecord[], read: (storagePath: string) => Promise<Blob | null>): NodePhotoClient {
  const photos = media.filter((one) => one.kind === "photo");
  return {
    from: () => {
      let ids: ReadonlySet<string> = new Set();
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        in: (_column: string, values: string[]) => {
          ids = new Set(values);
          return query;
        },
        order: () => Object.assign(
          Promise.resolve({
            data: photos.filter((media) => media.node_id !== null && ids.has(media.node_id)).sort((a, b) => a.captured_at_ms - b.captured_at_ms) as unknown,
            error: null as unknown,
          }),
          query,
        ),
      };
      return query as unknown as ReturnType<NodePhotoClient["from"]>;
    },
    storage: {
      from: () => ({
        download: async (path) => {
          const data = await read(path);
          return data ? { data, error: null } : { data: null, error: new Error("No photo") };
        },
      }),
    },
  };
}
