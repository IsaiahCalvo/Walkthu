import {
  hiddenLayerIds,
  isOnHiddenLayer,
  normalizeLayerState,
} from "@/lib/annotation-layers";
import { isLiveRecording } from "@/lib/stale-recordings";
import { parsePageOrder, type PageOrderReference } from "@/lib/page-order";
import {
  mapAnnotationsByPage,
  mapMedia,
  mapNodes,
  mapNotes,
  partitionMedia,
  partitionNotes,
  recordingStartedAtMap,
  type RawAnnotation,
  type RawMedia,
  type RawNode,
  type RawNote,
} from "./details-mappers";
import type { PublicShareCategoryRow } from "./public-share-categories";
import type { StorageUrlSigner } from "./storage-urls";
import {
  mapImportedPdfAnnotationEditsByAssetPage,
  type RawImportedPdfAnnotationEdit,
} from "./details-annotations";
import type {
  ActionItemRecord,
  AnnotationRecord,
  AudioRecordingRecord,
  FloorAssetRecord,
  FloorRecord,
  NodeTypeRecord,
  TranscriptRecord,
  WalkthroughDetails,
} from "./types";

export type PublicShareLinkMeta = {
  createdAt: string | null;
  expiresAt: string | null;
};

export type PublicShareWalkthroughRow = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  owner_id: string;
  /** Present once the share function returns it (20261113222651). */
  page_order?: unknown;
  /** Present once the share function returns it (20261202020000). */
  annotation_layers?: unknown;
};

export type PublicShareFloorRow = Omit<FloorRecord, "floor_assets"> & {
  floor_assets?: FloorAssetRecord[] | null;
};

export type PublicShareNodeRow = {
  id: string;
  floor_id: string;
  title: string;
  page_index: number | null;
  x_pct: number | null;
  y_pct: number | null;
  updated_at: string;
  node_type_id?: string | null;
  created_during_recording_id?: string | null;
  /** Added by withCategoriesAndPlaces; the share function doesn't return them. */
  building?: string | null;
  wing?: string | null;
  floor_label?: string | null;
  location?: string | null;
};

export type PublicShareMediaRow = {
  id: string;
  kind: string;
  node_id: string | null;
  captured_at_ms: number;
  storage_path: string;
  created_during_recording_id?: string | null;
};

export type PublicShareNoteRow = {
  id: string;
  node_id: string | null;
  floor_id: string | null;
  walkthrough_id: string;
  input_kind: string;
  text: string | null;
  updated_at: string;
  created_during_recording_id?: string | null;
};

export type PublicShareAudioRecordingRow = Omit<
  AudioRecordingRecord,
  "paused_at" | "paused_duration_ms"
> &
  Partial<Pick<AudioRecordingRecord, "paused_at" | "paused_duration_ms">>;

export type PublicShareRows = {
  walkthrough: PublicShareWalkthroughRow;
  floors: PublicShareFloorRow[] | null;
  nodes: PublicShareNodeRow[] | null;
  mediaAssets: PublicShareMediaRow[] | null;
  notes: PublicShareNoteRow[] | null;
  audioRecordings: PublicShareAudioRecordingRow[] | null;
  transcripts: TranscriptRecord[] | null;
  actionItems: ActionItemRecord[] | null;
  importedPdfAnnotationEdits?: RawImportedPdfAnnotationEdit[];
  annotations?: RawAnnotation[];
  /** The Categories these Nodes use; added by withCategoriesAndPlaces. */
  categories?: PublicShareCategoryRow[];
};

export type PublicShareBundleRow = {
  link_created_at: string | null;
  link_expires_at: string | null;
  walkthrough: PublicShareWalkthroughRow | null;
  floors: PublicShareFloorRow[] | null;
  nodes: PublicShareNodeRow[] | null;
  media_assets: PublicShareMediaRow[] | null;
  notes: PublicShareNoteRow[] | null;
  audio_recordings: PublicShareAudioRecordingRow[] | null;
  transcripts: TranscriptRecord[] | null;
  action_items: ActionItemRecord[] | null;
  imported_pdf_annotation_edits?: RawImportedPdfAnnotationEdit[] | null;
  annotations?: RawAnnotation[] | null;
};

export function rowsFromPublicShareBundle(
  row: PublicShareBundleRow | null | undefined,
): { rows: PublicShareRows; linkMeta: PublicShareLinkMeta } | null {
  if (!row?.walkthrough) return null;

  return {
    rows: withoutHiddenPages({
      walkthrough: row.walkthrough,
      floors: asArray(row.floors),
      nodes: asArray(row.nodes),
      mediaAssets: asArray(row.media_assets),
      notes: asArray(row.notes),
      audioRecordings: asArray(row.audio_recordings),
      transcripts: asArray(row.transcripts),
      actionItems: asArray(row.action_items),
      importedPdfAnnotationEdits: asArray(row.imported_pdf_annotation_edits),
      ...(row.annotations !== undefined
        ? { annotations: asArray(row.annotations) }
        : {}),
    }),
    linkMeta: {
      createdAt: row.link_created_at,
      expiresAt: row.link_expires_at,
    },
  };
}

function pageKey(floorId: unknown, pageIndex: unknown): string | null {
  if (typeof floorId !== "string") return null;
  const numeric = Number(pageIndex ?? 0);
  const index = Number.isInteger(numeric) && numeric >= 0 ? numeric : 0;
  return `${floorId.toLowerCase()}:${index}`;
}

/**
 * A page deleted in Pages stays in the walkthrough as `hidden: true` so Undo
 * can bring it back. A share leaves it out entirely: its Nodes, their notes
 * and media, and its imported PDF edits. Every share path (page, page data,
 * asset route) reads rows through here, so the asset route can't serve a
 * deleted page's photo even when the database still returns it.
 */
export function withoutHiddenPages(rows: PublicShareRows): PublicShareRows {
  const hiddenPageKeys = new Set(
    (parsePageOrder(rows.walkthrough.page_order) ?? [])
      .filter((page) => page.hidden === true)
      .map((page) => pageKey(page.floorId, page.pageIndex)),
  );
  if (hiddenPageKeys.size === 0) return rows;

  const droppedNodeIds = new Set<string>();
  const nodes = (rows.nodes ?? []).filter((node) => {
    if (!hiddenPageKeys.has(pageKey(node.floor_id, node.page_index))) return true;
    droppedNodeIds.add(node.id.toLowerCase());
    return false;
  });
  const onDroppedNode = (nodeId: string | null) =>
    nodeId !== null && droppedNodeIds.has(nodeId.toLowerCase());

  return {
    ...rows,
    nodes,
    mediaAssets: (rows.mediaAssets ?? []).filter((media) => !onDroppedNode(media.node_id)),
    notes: (rows.notes ?? []).filter((note) => !onDroppedNode(note.node_id)),
    importedPdfAnnotationEdits: (rows.importedPdfAnnotationEdits ?? []).filter(
      (edit) => !hiddenPageKeys.has(pageKey(edit.floor_id, edit.page_index)),
    ),
  };
}

export async function assemblePublicShareDetails({
  rows: bundleRows,
  signer,
}: {
  rows: PublicShareRows;
  signer: Pick<StorageUrlSigner, "signedMediaUrl">;
}): Promise<WalkthroughDetails> {
  const rows = withoutHiddenPages(bundleRows);
  const recordingsList: AudioRecordingRecord[] = [];
  const recordingStartedAtById = recordingStartedAtMap(recordingsList);
  const placeById = new Map((rows.nodes ?? []).map((row) => [row.id, row]));
  const nodes = mapNodes(toRawNodes(rows.nodes), recordingStartedAtById).map((node) => {
    const place = placeById.get(node.id);
    return {
      ...node,
      building: place?.building ?? null,
      wing: place?.wing ?? null,
      floorLabel: place?.floor_label ?? null,
      location: place?.location ?? null,
    };
  });
  const [floors, nodeTypes, mediaAssets] = await Promise.all([
    signPublicShareFloors(rows.floors, signer),
    signPublicShareCategories(rows, signer),
    mapMedia(
      toRawMedia(rows.mediaAssets),
      recordingStartedAtById,
      signer.signedMediaUrl,
    ),
  ]);
  const notes = mapNotes(toRawNotes(rows.notes), recordingStartedAtById);
  const { nodeMedia, nodeAudio, globalMedia } = partitionMedia(mediaAssets);
  const { nodeNotes, walkthroughNotes } = partitionNotes(notes);
  const transcripts: TranscriptRecord[] = [];
  const actionItems: ActionItemRecord[] = [];
  const now = new Date();
  const activeRecording =
    recordingsList.find((recording) => isLiveRecording(recording, now)) ?? null;
  const latestCompletedRecording =
    recordingsList.find((recording) => recording.ended_at !== null) ?? null;
  const hasCleanedTranscript = transcripts.some(
    (transcript) =>
      transcript.kind === "cleaned" &&
      (!latestCompletedRecording ||
        transcript.recording_id === latestCompletedRecording.id),
  );

  const pageOrder = parsePageOrder(rows.walkthrough.page_order) ?? [];
  const annotationsByPage = mapPublicShareAnnotationsByPage(rows, pageOrder);

  return {
    id: rows.walkthrough.id,
    name: rows.walkthrough.name,
    address: rows.walkthrough.address,
    status: rows.walkthrough.status,
    updated_at: rows.walkthrough.updated_at,
    owner_id: rows.walkthrough.owner_id,
    pageOrder,
    floors,
    shares: [],
    nodes,
    nodeTypes,
    templates: [],
    mediaAssets,
    notes,
    audioRecordings: recordingsList,
    transcripts,
    transcriptCues: [],
    transcriptInsights: [],
    actionItems,
    nodeMedia,
    nodeAudio,
    globalMedia,
    nodeNotes,
    walkthroughNotes,
    activeRecording,
    latestCompletedRecording,
    hasCleanedTranscript,
    audioRanges: [],
    annotationsByPage,
    importedPdfAnnotationEditsByAssetPage:
      mapImportedPdfAnnotationEditsByAssetPage(
        rows.importedPdfAnnotationEdits ?? [],
        rows.walkthrough.id,
      ),
  };
}

function mapPublicShareAnnotationsByPage(
  rows: PublicShareRows,
  pageOrder: readonly PageOrderReference[],
): Record<string, AnnotationRecord[]> {
  const rawAnnotations = rows.annotations;
  if (!Array.isArray(rawAnnotations) || rawAnnotations.length === 0) return {};

  const activeFloorIds = new Set(
    (rows.floors ?? []).map((floor) => floor.id.toLowerCase()),
  );
  const hiddenPageKeys = new Set(
    pageOrder
      .filter((page) => page.hidden === true)
      .map((page) => `${page.floorId.toLowerCase()}:${page.pageIndex}`),
  );

  const visibleRaw = rawAnnotations.filter((annotation) => {
    if (!annotation || typeof annotation !== "object") return false;
    if ("deleted_at" in annotation && annotation.deleted_at != null) return false;
    if (annotation.walkthrough_id !== rows.walkthrough.id) return false;
    if (
      annotation.floor_id !== null &&
      !activeFloorIds.has(annotation.floor_id.toLowerCase())
    ) {
      return false;
    }
    const pageKey = `${annotation.floor_id ? annotation.floor_id.toLowerCase() : "all"}:${annotation.page_index}`;
    if (hiddenPageKeys.has(pageKey)) return false;
    return true;
  });

  const mapped = mapAnnotationsByPage(visibleRaw);
  const layers = normalizeLayerState(rows.walkthrough.annotation_layers);
  const hiddenLayers = hiddenLayerIds(layers);
  if (!hiddenLayers) return mapped;

  const filtered: Record<string, AnnotationRecord[]> = {};
  for (const [pageKey, list] of Object.entries(mapped)) {
    const shown = list.filter(
      (annotation) => !isOnHiddenLayer(annotation.stroke, layers, hiddenLayers),
    );
    if (shown.length > 0) filtered[pageKey] = shown;
  }
  return filtered;
}

/** The icon goes out as a link only, so its stored path stays on the server. */
async function signPublicShareCategories(
  rows: PublicShareRows,
  signer: Pick<StorageUrlSigner, "signedMediaUrl">,
): Promise<NodeTypeRecord[]> {
  return Promise.all(
    (rows.categories ?? []).map(async (row) => ({
      id: row.id,
      template_id: null,
      walkthrough_id: rows.walkthrough.id,
      name: row.name,
      color: row.color,
      fill_color: row.fill_color,
      text_color: row.text_color,
      glyph: row.glyph,
      icon_storage_path: null,
      icon_mode: row.icon_mode,
      icon_offset_x: row.icon_offset_x,
      icon_offset_y: row.icon_offset_y,
      icon_scale: row.icon_scale,
      sort_order: row.sort_order,
      iconSignedUrl: row.icon_storage_path ? await signer.signedMediaUrl(row.icon_storage_path) : null,
    })),
  );
}

async function signPublicShareFloors(
  floors: PublicShareFloorRow[] | null,
  signer: Pick<StorageUrlSigner, "signedMediaUrl">,
): Promise<FloorRecord[]> {
  return Promise.all(
    (floors ?? []).map(async (floor) => {
      const rasterPreviews = (floor.floor_assets ?? []).filter(
        (asset) =>
          asset.kind === "raster" &&
          asset.format === "jpeg" &&
          asset.original_filename === "first-page.jpg" &&
          asset.source_asset_id &&
          asset.width &&
          asset.height,
      );
      const previewUrls = new Map(
        await Promise.all(
          rasterPreviews.map(
            async (asset) =>
              [
                asset.source_asset_id!,
                {
                  assetId: asset.id,
                  url: await signer.signedMediaUrl(asset.storage_path),
                  width: asset.width!,
                  height: asset.height!,
                },
              ] as const,
          ),
        ),
      );
      return {
        ...floor,
        floor_assets: await Promise.all(
          (floor.floor_assets ?? [])
            .filter(
              (asset) =>
                !(
                  asset.kind === "raster" &&
                  asset.format === "jpeg" &&
                  asset.original_filename === "first-page.jpg"
                ),
            )
            .map(async (asset) => {
              const preview = previewUrls.get(asset.id);
              return {
                ...asset,
                signedUrl: await signer.signedMediaUrl(asset.storage_path),
                preview: preview?.url ? { ...preview, url: preview.url } : null,
              };
            }),
        ),
      };
    }),
  );
}

function toRawNodes(rows: PublicShareNodeRow[] | null): RawNode[] {
  return (rows ?? []).map((row) => ({
    id: row.id,
    floor_id: row.floor_id,
    node_type_id: row.node_type_id ?? null,
    title: row.title,
    page_index: row.page_index,
    x_pct: row.x_pct,
    y_pct: row.y_pct,
    updated_at: row.updated_at,
    created_during_recording_id: row.created_during_recording_id ?? null,
  }));
}

function asArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function toRawMedia(rows: PublicShareMediaRow[] | null): RawMedia[] {
  return (rows ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    node_id: row.node_id,
    captured_at_ms: row.captured_at_ms,
    storage_path: row.storage_path,
    created_during_recording_id: row.created_during_recording_id ?? null,
  }));
}

function toRawNotes(rows: PublicShareNoteRow[] | null): RawNote[] {
  return (rows ?? []).map((row) => ({
    id: row.id,
    node_id: row.node_id,
    floor_id: row.floor_id,
    walkthrough_id: row.walkthrough_id,
    input_kind: row.input_kind,
    text: row.text,
    updated_at: row.updated_at,
    created_during_recording_id: row.created_during_recording_id ?? null,
  }));
}
