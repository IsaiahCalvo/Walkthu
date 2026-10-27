import { ConnectorElementModel, NoteBlockModel, NoteDisplayMode } from "@blocksuite/affine/model";
import { ConnectorPathGenerator } from "@blocksuite/affine/gfx/connector";
import { PointLocation } from "@blocksuite/global/gfx";
import type { BlockModel } from "@blocksuite/store";
import type { GfxController, GfxModel } from "@blocksuite/std/gfx";
import { notesCalloutEdge, type NotesCalloutGeometry, type NotesCalloutPoint } from "./callout-geometry";

export type NotesCalloutLeader = ConnectorElementModel & { walkthruCalloutKnee: NotesCalloutPoint };
export type NotesCallout = { note: NoteBlockModel; leader: NotesCalloutLeader };
type CalloutIndex = { refs: number; byNote: Map<string, NotesCalloutLeader>; byLeader: Map<string, string>; stop: () => void };
const indexes = new WeakMap<NonNullable<GfxController["surface"]>, CalloutIndex>();

/** Mounted views share one native surface and one bounded relationship index. */
export function installNotesCalloutIndex(gfx: GfxController): () => void {
  const surface = gfx.surface;
  if (!surface) return () => {};
  let index = indexes.get(surface);
  if (!index) {
    const byNote = new Map<string, NotesCalloutLeader>(), byLeader = new Map<string, string>();
    const remove = (id: string) => { const note = byLeader.get(id); if (note && byNote.get(note)?.id === id) byNote.delete(note); byLeader.delete(id); };
    const update = (id: string) => {
      remove(id); const leader = surface.getElementById(id);
      if (!isNotesCalloutLeader(leader) || !leader.source.id) return;
      byNote.set(leader.source.id, leader); byLeader.set(id, leader.source.id);
    };
    surface.getElementsByType("connector").forEach(leader => update(leader.id));
    const added = surface.elementAdded.subscribe(({ id }) => update(id)), removed = surface.elementRemoved.subscribe(({ id }) => remove(id));
    const updated = surface.elementUpdated.subscribe(({ id, props, oldValues }) => { if (["source", "walkthruCalloutKnee"].some(key => Object.hasOwn(props, key) || Object.hasOwn(oldValues, key))) update(id); });
    index = { refs: 0, byNote, byLeader, stop: () => { added.unsubscribe(); removed.unsubscribe(); updated.unsubscribe(); } }; indexes.set(surface, index);
  }
  index.refs++;
  const owned = index;
  return () => { if (--owned.refs === 0) { owned.stop(); indexes.delete(surface); } };
}

export function isNotesCalloutLeader(model: unknown): model is NotesCalloutLeader {
  const candidate = model as NotesCalloutLeader | null;
  return candidate instanceof ConnectorElementModel && Array.isArray(candidate.walkthruCalloutKnee) && candidate.walkthruCalloutKnee.length === 2;
}

export function notesCalloutFor(gfx: GfxController, input: string | GfxModel | BlockModel | null | undefined): NotesCallout | null {
  let model = typeof input === "string" ? gfx.getElementById(input) ?? gfx.doc.getModelById(input) : input;
  if (!model || !gfx.surface) return null;
  if (isNotesCalloutLeader(model)) {
    const note = model.source.id && gfx.doc.getModelById(model.source.id);
    return note instanceof NoteBlockModel && note.props.displayMode === NoteDisplayMode.EdgelessOnly ? { note, leader: model } : null;
  }
  if (!(model instanceof NoteBlockModel) && "flavour" in model) {
    while (model && !(model instanceof NoteBlockModel)) model = gfx.doc.getParent(model as BlockModel) ?? null;
  }
  if (!(model instanceof NoteBlockModel) || model.props.displayMode !== NoteDisplayMode.EdgelessOnly) return null;
  const index = indexes.get(gfx.surface);
  const leader = index ? index.byNote.get(model.id) : gfx.surface.getElementsByType("connector").find(item => isNotesCalloutLeader(item) && item.source.id === model!.id) as NotesCalloutLeader | undefined;
  return leader ? { note: model, leader } : null;
}

export function notesSelectedCallout(gfx: GfxController | null): NotesCallout | null {
  if (!gfx) return null;
  const ids = [...gfx.selection.selectedIds, ...gfx.std.selection.value.filter(selection => !["surface", "cursor"].includes(selection.type)).flatMap(selection => selection.type === "text" ? [(selection as import("@blocksuite/std").TextSelection).from.blockId] : [selection.blockId])];
  const found = ids.map(id => notesCalloutFor(gfx, id)).filter((callout): callout is NotesCallout => !!callout);
  return found.length === ids.length && found.length && found.every(callout => callout.note.id === found[0].note.id) ? found[0] : null;
}

export function notesCalloutGeometry(callout: NotesCallout): NotesCalloutGeometry | null {
  const box = JSON.parse(callout.note.xywh) as NotesCalloutGeometry["box"], knee = callout.leader.walkthruCalloutKnee, tip = callout.leader.target.position;
  return knee && tip && [...box, ...knee, ...tip].every(Number.isFinite) ? { box: [...box], knee: [...knee], tip: [...tip] } : null;
}

/** Native paths are local geometry; the persistent association remains source.id. */
export function refreshNotesCallout(leader: NotesCalloutLeader, note: BlockModel | null | undefined) {
  if (!isNotesCalloutLeader(leader) || !(note instanceof NoteBlockModel) || !leader.target.position) return;
  const box = JSON.parse(note.xywh) as NotesCalloutGeometry["box"], knee = leader.walkthruCalloutKnee!;
  const points = [notesCalloutEdge(box, knee), knee, leader.target.position];
  // The native watcher can derive its endpoint path after load or undo. Local
  // path events restore our three points once, without re-emitting an already
  // settled path or touching the persisted connector properties.
  if (leader.absolutePath.length === points.length && leader.absolutePath.every((point, index) => Math.abs(point[0] - points[index][0]) < 1e-7 && Math.abs(point[1] - points[index][1]) < 1e-7)) return;
  ConnectorPathGenerator.updatePath(leader, points.map(point => new PointLocation([...point])));
}

export function deleteNotesCallout(gfx: GfxController, callout: NotesCallout) {
  if (gfx.doc.readonly || callout.note.isLocked() || callout.leader.isLocked()) return;
  gfx.doc.transact(() => {
    gfx.surface?.deleteElement(callout.leader.id);
    if (gfx.doc.hasBlock(callout.note.id)) gfx.doc.deleteBlock(callout.note);
  });
}
