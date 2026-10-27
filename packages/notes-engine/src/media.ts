import { ImageStoreExtension } from "@blocksuite/affine/blocks/image/store";
import { ImageViewExtension } from "@blocksuite/affine/blocks/image/view";
import { AttachmentStoreExtension } from "@blocksuite/affine/blocks/attachment/store";
import { AttachmentViewExtension } from "@blocksuite/affine/blocks/attachment/view";
import type { GfxController } from "@blocksuite/std/gfx";
import type { Store } from "@blocksuite/store";
import { NOTES_MEDIA_MAX_REFERENCES } from "@walkthrough/shared";
import * as Y from "yjs";
import type { NotesMediaReference } from "./types";
import type { NotesWorkspace } from "./workspace";
import { NOTES_COORDINATE_LIMIT, notesPlacementBounds, type NotesCanvasBounds } from "./canvas-session";
import { notesViewportOrigin } from "./quadrant-boundary";
import { notesVisualBounds } from "./quadrant-geometry";
import { isNotesMediaMime, isNotesMediaSourceId, NOTES_MEDIA_MAX_BYTES } from "./media-source";
import { NotesMediaPlayerViewExtension } from "./media-player";

export { NOTES_MEDIA_MAX_BYTES } from "./media-source";
export const notesMediaStoreProviders = [ImageStoreExtension, AttachmentStoreExtension];
export const notesMediaViewProviders = [ImageViewExtension, AttachmentViewExtension, NotesMediaPlayerViewExtension];

export function isNotesMediaReference(value: unknown): value is NotesMediaReference {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const ref = value as Partial<NotesMediaReference>;
  return isNotesMediaSourceId(ref.sourceId) && typeof ref.name === "string" && ref.name.length > 0 && ref.name.length <= 255 &&
    !/[\u0000-\u001f\u007f]/.test(ref.name) && isNotesMediaMime(ref.type) &&
    typeof ref.size === "number" && Number.isSafeInteger(ref.size) && ref.size > 0 && ref.size <= NOTES_MEDIA_MAX_BYTES &&
    [ref.width, ref.height].every(dimension => dimension === undefined || typeof dimension === "number" && Number.isFinite(dimension) && dimension > 0 && dimension <= 100_000);
}

function notesMediaHasCapacity(store: Store, sourceId: string): boolean {
  const doc = store.spaceDoc, blocks = doc.getMap<Y.Map<unknown>>("blocks"), references = new Set<string>();
  const mediaBlock = (parent: unknown): parent is Y.Map<unknown> => {
    if (!(parent instanceof Y.Map) || parent._item?.parent !== blocks) return false;
    const flavour = parent.get("sys:flavour") ?? parent._map.get("sys:flavour")?.content.getContent()[0];
    return flavour === "affine:image" || flavour === "affine:attachment";
  };
  for (const block of blocks.values()) if (mediaBlock(block)) {
    const ref = block.get("prop:sourceId");
    if (isNotesMediaSourceId(ref)) references.add(ref);
  }
  // Undo retains deleted/superseded native properties in the saved snapshot.
  // Empty GC markers contribute no reference, just as in the server guard.
  for (const structs of doc.store.clients.values()) for (const item of structs) {
    if (!(item instanceof Y.Item) || item.parentSub !== "prop:sourceId" || !mediaBlock(item.parent)) continue;
    for (const ref of item.content.getContent()) if (isNotesMediaSourceId(ref)) references.add(ref);
  }
  return references.size <= NOTES_MEDIA_MAX_REFERENCES && (references.has(sourceId) || references.size < NOTES_MEDIA_MAX_REFERENCES);
}

function notesMediaPlacement(gfx: GfxController, width: number, height: number): NotesCanvasBounds | null {
  const viewport = gfx.viewport, scale = viewport.zoom * viewport.viewScale;
  if (!Number.isFinite(scale) || scale <= 0 || viewport.width <= 32 || viewport.height <= 32) return null;
  const origin = notesViewportOrigin(viewport), padding = 16 / scale;
  const x = Math.max(origin[0], viewport.centerX - viewport.width / (2 * scale) + padding);
  let y = Math.max(origin[1], viewport.centerY - viewport.height / (2 * scale) + padding);
  const occupied = gfx.gfxElements.map(model => notesVisualBounds([model.x, model.y, model.w, model.h], model.rotate))
    .filter(bounds => bounds.every(Number.isFinite) && bounds[2] >= 0 && bounds[3] >= 0)
    .sort((a, b) => a[1] - b[1]);
  // The horizontal lane stays fixed. Visiting rectangles in top order allows
  // each collision to append below it without moving any existing model.
  for (const [left, top, w, h] of occupied) {
    if (x + width + 24 > left && x < left + w + 24 && y + height + 24 > top && y < top + h + 24) y = top + h + 24;
  }
  if (x + width > NOTES_COORDINATE_LIMIT || y + height > NOTES_COORDINATE_LIMIT) return null;
  return notesPlacementBounds(x, y, width, height, origin);
}

function revealNotesMedia(gfx: GfxController, bounds: NotesCanvasBounds): void {
  const viewport = gfx.viewport, scale = viewport.zoom * viewport.viewScale;
  const padding = 16 / scale, halfWidth = viewport.width / (2 * scale), halfHeight = viewport.height / (2 * scale);
  const visibleHeight = Math.min(bounds[3], Math.max(0, 2 * halfHeight - 2 * padding));
  const x = Math.max(viewport.centerX, bounds[0] + bounds[2] + padding - halfWidth);
  const y = Math.max(viewport.centerY, bounds[1] + visibleHeight + padding - halfHeight);
  if (x !== viewport.centerX || y !== viewport.centerY) viewport.setCenter(x, y);
}

/** Called after the browser upload has received its server-validated reference. */
export function insertNotesMedia(gfx: GfxController, ref: NotesMediaReference, blob?: Blob): boolean {
  const store = gfx.doc, surface = gfx.surface;
  if (store.readonly || !surface || !isNotesMediaReference(ref)) return false;
  if (!notesMediaHasCapacity(store, ref.sourceId)) return false;
  if (blob && (blob.type !== ref.type || blob.size !== ref.size)) return false;
  const image = ref.type.startsWith("image/"), video = ref.type.startsWith("video/");
  if (!store.schema.flavourSchemaMap.has(image ? "affine:image" : "affine:attachment")) return false;
  const viewport = gfx.viewport, scale = viewport.zoom * viewport.viewScale;
  if (!Number.isFinite(scale) || scale <= 0 || viewport.width <= 32 || viewport.height <= 32) return false;
  const availableWidth = (viewport.width - 32) / scale;
  const naturalWidth = ref.width ?? 320, naturalHeight = ref.height ?? 240;
  const imageScale = Math.min(1, Math.min(480, availableWidth) / naturalWidth, 360 / naturalHeight);
  const width = image ? naturalWidth * imageScale : Math.min(video ? 480 : 420, availableWidth);
  const height = image ? naturalHeight * imageScale : video ? width * 544 / 752 : Math.max(96, width * 80 / 752);
  const bounds = notesMediaPlacement(gfx, width, height);
  if (!bounds) return false;
  const workspace = store.workspace as NotesWorkspace;
  if (blob && (!workspace.seedMedia || !workspace.seedMedia(ref.sourceId, blob))) return false;
  store.captureSync();
  let blockId = "";
  store.transact(() => {
    blockId = store.addBlock(image ? "affine:image" : "affine:attachment", {
      sourceId: ref.sourceId, size: ref.size, xywh: JSON.stringify(bounds), index: gfx.layer.generateIndex(), rotate: 0,
      ...(image ? { width: naturalWidth, height: naturalHeight, caption: "" } : {
        name: ref.name, type: ref.type, embed: true, style: video ? "video" : "horizontalThin", caption: "", footnoteIdentifier: null,
      }),
    }, surface);
  });
  store.captureSync();
  gfx.selection.set({ elements: [blockId], editing: false });
  revealNotesMedia(gfx, bounds);
  return true;
}
