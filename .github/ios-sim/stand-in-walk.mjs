// One walk with a plan, two Nodes, a note and a mark, as the database answers
// for it, so the flows can check that a walk opened on the web screens is on
// the phone with no signal.
import { readFileSync } from "node:fs";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const USER_ID = id(1);
export const WALK_ID = id(100);
const FLOOR = id(200);
const PDF = id(300);
const PICTURE = id(301);
const CAMERA = id(400);
const at = "2026-12-01T12:00:00+00:00";

const node = (n, title, x_pct, y_pct) => ({
  id: id(n), walkthrough_id: WALK_ID, floor_id: FLOOR, title, x_pct, y_pct, page_index: 0, node_type_id: CAMERA,
  location: null, building: null, wing: null, floor_label: null, updated_at: at, deleted_at: null,
});
const line = [{ xPct: 0.1, yPct: 0.6 }, { xPct: 0.5, yPct: 0.6 }];
const asset = (assetId, kind, name, format, source) => ({
  id: assetId, walkthrough_id: WALK_ID, floor_id: FLOOR, kind, format, original_filename: name, source_asset_id: source,
  storage_path: `${USER_ID}/${WALK_ID}/${kind}/${assetId}/v1/${name}`, updated_at: at, deleted_at: null,
});

const tables = {
  walkthroughs: [{
    id: WALK_ID, name: "Stand-in walk", address: null, status: "draft", owner_id: USER_ID, created_at: at,
    updated_at: at, archived_at: null, deleted_at: null, page_order: null,
  }],
  floors: [{
    id: FLOOR, walkthrough_id: WALK_ID, name: "First floor", level_index: 0, active_asset_id: PDF, deleted_at: null,
  }],
  floor_assets: [asset(PDF, "source", "plan.pdf", "pdf", null), asset(PICTURE, "raster", "first-page.jpg", "jpg", PDF)],
  node_types: [{
    id: CAMERA, walkthrough_id: WALK_ID, template_id: null, name: "Camera", color: "#e07a5e", sort_order: 0,
    fill_color: null, text_color: null, glyph: null, icon_storage_path: null, icon_mode: null, icon_offset_x: null,
    icon_offset_y: null, icon_scale: null, deleted_at: null,
  }],
  nodes: [node(500, "CAM-1", 0.25, 0.4), node(501, "CAM-2", 0.75, 0.4)],
  notes: [{ id: id(600), walkthrough_id: WALK_ID, node_id: id(500), text: "Above the door", updated_at: at, deleted_at: null }],
  annotations: [{
    id: id(700), walkthrough_id: WALK_ID, floor_id: FLOOR, page_index: 0, version: 1, deleted_at: null, kind: "pen",
    updated_at: at,
    stroke: { points: line, geometry: { type: "centerline", segments: [line] }, color: "#e11d48", widthPx: 4, opacity: 1 },
  }],
};

const files = {
  pdf: { type: "application/pdf", body: readFileSync(new URL("./plan.pdf", import.meta.url)) },
  jpg: { type: "image/jpeg", body: readFileSync(new URL("./plan-page.jpg", import.meta.url)) },
};
export const fileFor = (path) => files[path.split(".").pop()] ?? null;

/** The rows a table read asks for: eq, in and is.null are all the app uses here. */
export function rowsFor(table, params) {
  return (tables[table] ?? []).filter((row) =>
    [...params].every(([column, rule]) => {
      if (!(column in row)) return true;
      if (rule.startsWith("eq.")) return String(row[column]) === rule.slice(3);
      if (rule.startsWith("in.(")) return rule.slice(4, -1).replaceAll('"', "").split(",").includes(String(row[column]));
      if (rule === "is.null") return row[column] === null;
      return true;
    }),
  );
}
