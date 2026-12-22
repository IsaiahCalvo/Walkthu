import { createHash } from "node:crypto";

// Builds the plan for Duplicate walkthrough (KAL-599): new ids for every row
// the database copies, and a new Storage path for every file. The database
// function walkthru.duplicate_walkthrough checks the plan against the live
// rows and refuses it if anything is missing or extra.

export type DuplicateSourceRows = {
  floors: Array<{ id: string; active_asset_id: string | null }>;
  assets: Array<{
    id: string;
    floor_id: string;
    storage_path: string;
    source_asset_id: string | null;
    kind: string;
    format: string;
    original_filename: string | null;
  }>;
  nodes: Array<{ id: string; floor_id: string }>;
  media: Array<{ id: string; node_id: string | null; storage_path: string }>;
  drawingNotes: Array<{ node_id: string | null; drawing_path: string }>;
  nodeTypes: Array<{ id: string; icon_storage_path: string | null }>;
};

export type DuplicatePlan = {
  walkthroughId: string;
  name: string;
  floors: Record<string, string>;
  assets: Record<string, { id: string; path: string }>;
  nodes: Record<string, string>;
  media: Record<string, { id: string; path: string }>;
  nodeTypes: Record<string, string>;
  blobs: Record<string, string>;
};

export const MAX_DUPLICATE_FILES = 1000;
const MAX_NAME = 200;

/** "Collier NYC" -> "Collier NYC (Copy)", kept within the name limit. */
export function duplicateName(name: string): string {
  const suffix = " (Copy)";
  const base = name.trim() || "Untitled walkthrough";
  return `${base.slice(0, MAX_NAME - suffix.length).trimEnd()}${suffix}`;
}

/** New ids that come out the same each time for one seed (a random uuid). */
export function seededIds(seed: string): () => string {
  let count = 0;
  return () => {
    const hex = createHash("sha256").update(`${seed}:${count}`).digest("hex");
    count += 1;
    const variant = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  };
}

function isPreview(asset: DuplicateSourceRows["assets"][number]) {
  return (
    asset.kind === "raster" &&
    asset.format === "jpeg" &&
    asset.original_filename === "first-page.jpg"
  );
}

function lastPart(path: string) {
  const name = path.split("/").pop() ?? "";
  return name && name !== "." && name !== ".." ? name : "file";
}

function extension(path: string) {
  const name = lastPart(path);
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : "bin";
}

export function buildDuplicatePlan(input: {
  userId: string;
  walkthroughId: string;
  name: string;
  rows: DuplicateSourceRows;
  newId: () => string;
}): DuplicatePlan {
  const { rows, newId } = input;
  const prefix = `${input.userId}/walkthroughs/${input.walkthroughId}/`;
  const plan: DuplicatePlan = {
    walkthroughId: input.walkthroughId,
    name: input.name,
    floors: {},
    assets: {},
    nodes: {},
    media: {},
    nodeTypes: {},
    blobs: {},
  };

  const active = new Set<string>();
  for (const floor of rows.floors) {
    plan.floors[floor.id] = newId();
    if (floor.active_asset_id) active.add(floor.active_asset_id);
  }
  // Each floor's current drawing, and that drawing's first-page preview.
  for (const asset of rows.assets) {
    if (!plan.floors[asset.floor_id]) continue;
    const copied =
      active.has(asset.id) ||
      (asset.source_asset_id !== null && active.has(asset.source_asset_id) && isPreview(asset));
    if (!copied) continue;
    const id = newId();
    const path = `${prefix}floors/${id}/${lastPart(asset.storage_path)}`;
    plan.assets[asset.id] = { id, path };
    plan.blobs[asset.storage_path] = path;
  }
  for (const node of rows.nodes) {
    if (plan.floors[node.floor_id]) plan.nodes[node.id] = newId();
  }
  for (const item of rows.media) {
    const node = item.node_id ? plan.nodes[item.node_id] : undefined;
    if (!node) continue;
    const id = newId();
    const path = `${prefix}nodes/${node}/media/${id}.${extension(item.storage_path)}`;
    plan.media[item.id] = { id, path };
    plan.blobs[item.storage_path] = path;
  }
  for (const note of rows.drawingNotes) {
    if (plan.blobs[note.drawing_path]) continue;
    const node = note.node_id ? plan.nodes[note.node_id] : undefined;
    const name = `${newId()}.${extension(note.drawing_path)}`;
    plan.blobs[note.drawing_path] = node
      ? `${prefix}nodes/${node}/media/${name}`
      : `${prefix}notes/${name}`;
  }
  for (const type of rows.nodeTypes) {
    const id = newId();
    plan.nodeTypes[type.id] = id;
    if (type.icon_storage_path && !plan.blobs[type.icon_storage_path]) {
      plan.blobs[type.icon_storage_path] =
        `${prefix}node-types/${id}/${lastPart(type.icon_storage_path)}`;
    }
  }
  return plan;
}
