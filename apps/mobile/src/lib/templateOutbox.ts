// Template edits made with no connection wait here and send themselves later,
// the web's scope (components/upload/templates/template-edit-outbox.ts): a
// template's name and description, a Category's name and look, and the
// Category order. Edits to one thing merge, so only the last of them is sent.
// Making, deleting, duplicating, moving, copying and sharing need the
// connection and say so instead.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  reorderCategories,
  updateCategory,
  updateTemplate,
  type CategoryPatch,
  type EditResult,
} from "@/lib/templateEdits";

export type QueuedTemplateEdit =
  | { kind: "template"; id: string; name?: string; description?: string | null }
  | { kind: "category"; id: string; templateId: string; patch: CategoryPatch }
  | { kind: "order"; templateId: string; ids: string[] };

export type TemplateView = {
  id: string;
  name: string;
  description: string | null;
  ownerId?: string;
  categories: CategoryView[];
};

export type CategoryView = {
  id: string;
  name: string;
  color: string | null;
  fill_color?: string | null;
  text_color?: string | null;
  glyph?: string | null;
  icon_storage_path?: string | null;
  icon_mode?: "inset" | "fullbleed" | null;
  icon_offset_x?: number | null;
  icon_offset_y?: number | null;
  icon_scale?: number | null;
  /** A signed address for the icon, while it lasts; never cached. */
  iconUrl?: string | null;
};

/** True when both edits change the same template, Category or Category order. */
export function sameTarget(a: QueuedTemplateEdit, b: QueuedTemplateEdit) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "order") return a.templateId === (b as typeof a).templateId;
  return a.id === (b as typeof a).id;
}

/** True when an edit to the same thing waits in the queue. */
export function queueHolds(queue: readonly QueuedTemplateEdit[], edit: QueuedTemplateEdit): boolean {
  return queue.some((queued) => sameTarget(queued, edit));
}

/** True when the edit renames its template or Category. */
export function changesName(edit: QueuedTemplateEdit): boolean {
  if (edit.kind === "template") return edit.name !== undefined;
  if (edit.kind === "category") return edit.patch.name !== undefined;
  return false;
}

/**
 * Adds an edit, merged into the last waiting edit to the same thing, so only
 * the newest value is sent. Names are unique, so renames are sent in the
 * order they were made (a rename that frees a name goes before the rename
 * that takes it):
 * - a look or description merged into a waiting rename stays where that
 *   rename is;
 * - a rename merged into a waiting look moves to the end, after every
 *   rename made before it;
 * - a second rename, with another thing's rename made in between, waits as
 *   its own edit after it, so the first rename still frees its name in time.
 */
export function mergeQueuedEdit(queue: readonly QueuedTemplateEdit[], edit: QueuedTemplateEdit): QueuedTemplateEdit[] {
  let index = -1;
  queue.forEach((queued, at) => { if (sameTarget(queued, edit)) index = at; });
  if (index < 0) return [...queue, edit];
  const queued = queue[index]!;
  const renameBetween = changesName(edit) && queue.slice(index + 1).some(changesName);
  if (renameBetween && changesName(queued)) return [...queue, edit];
  const merged: QueuedTemplateEdit = queued.kind === "category" && edit.kind === "category"
    ? { ...edit, patch: { ...queued.patch, ...edit.patch } }
    : queued.kind === "template" && edit.kind === "template"
      ? { ...queued, ...edit }
      : edit;
  if (renameBetween) return [...queue.filter((_, at) => at !== index), merged];
  return queue.map((other, at) => (at === index ? merged : other));
}

/** The same edit with its name left out, or null when the name was all it changed. */
export function withoutName(edit: QueuedTemplateEdit): QueuedTemplateEdit | null {
  if (edit.kind === "category" && edit.patch.name !== undefined) {
    const { name: _name, ...rest } = edit.patch;
    return Object.keys(rest).length > 0 ? { ...edit, patch: rest } : null;
  }
  if (edit.kind === "template" && edit.name !== undefined) {
    const { name: _name, ...rest } = edit;
    return rest.description !== undefined ? rest : null;
  }
  return null;
}

/** Shows waiting edits on the rows read from the server or the cache. */
export function applyQueuedEdits(rows: readonly TemplateView[], queue: readonly QueuedTemplateEdit[]): TemplateView[] {
  return rows.map((template) => {
    let next: TemplateView = template;
    for (const edit of queue) {
      if (edit.kind === "template" && edit.id === template.id) {
        next = {
          ...next,
          ...(edit.name !== undefined ? { name: edit.name } : {}),
          ...(edit.description !== undefined ? { description: edit.description } : {}),
        };
      } else if (edit.kind === "category" && edit.templateId === template.id) {
        next = {
          ...next,
          categories: next.categories.map((category) => (category.id === edit.id ? { ...category, ...edit.patch } : category)),
        };
      } else if (edit.kind === "order" && edit.templateId === template.id) {
        const position = new Map(edit.ids.map((id, index) => [id, index]));
        next = {
          ...next,
          categories: [...next.categories].sort((a, b) => (position.get(a.id) ?? 1e9) - (position.get(b.id) ?? 1e9)),
        };
      }
    }
    return next;
  });
}

export function queueKey(userId: string) {
  return `walkthrough.templateEdits.${userId}`;
}

function isQueuedEdit(value: unknown): value is QueuedTemplateEdit {
  const edit = value as QueuedTemplateEdit | null;
  if (!edit || typeof edit !== "object") return false;
  if (edit.kind === "template") return typeof edit.id === "string";
  if (edit.kind === "category") return typeof edit.id === "string" && typeof edit.templateId === "string" && typeof edit.patch === "object";
  if (edit.kind === "order") return typeof edit.templateId === "string" && Array.isArray(edit.ids);
  return false;
}

export async function readQueue(userId: string): Promise<QueuedTemplateEdit[]> {
  try {
    const raw = await AsyncStorage.getItem(queueKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isQueuedEdit) : [];
  } catch {
    return [];
  }
}

export async function writeQueue(userId: string, queue: readonly QueuedTemplateEdit[]) {
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify(queue)).catch(() => undefined);
}

export async function enqueueTemplateEdit(userId: string, edit: QueuedTemplateEdit): Promise<QueuedTemplateEdit[]> {
  const next = mergeQueuedEdit(await readQueue(userId), edit);
  await writeQueue(userId, next);
  return next;
}

export function sendQueuedEdit(userId: string, edit: QueuedTemplateEdit): Promise<EditResult> {
  if (edit.kind === "template") {
    return updateTemplate(userId, edit.id, {
      ...(edit.name !== undefined ? { name: edit.name } : {}),
      ...(edit.description !== undefined ? { description: edit.description } : {}),
    });
  }
  if (edit.kind === "category") return updateCategory(userId, edit.id, edit.patch);
  return reorderCategories(userId, edit.templateId, edit.ids);
}

/**
 * Sends what waits, oldest first. A send that still can't reach the server
 * stops the run and keeps the rest; one the server refuses is dropped, and
 * its reason is returned so the person is told.
 */
export async function replayTemplateEdits(
  userId: string,
  send: (edit: QueuedTemplateEdit) => Promise<EditResult> = (edit) => sendQueuedEdit(userId, edit),
): Promise<{ sent: number; waiting: number; refused: string[] }> {
  const queue = await readQueue(userId);
  if (queue.length === 0) return { sent: 0, waiting: 0, refused: [] };
  const refused: string[] = [];
  let sent = 0;
  let index = 0;
  for (; index < queue.length; index += 1) {
    const edit = queue[index]!;
    const result = await send(edit);
    if (!result.ok && result.offline) break;
    if (result.ok) {
      sent += 1;
      continue;
    }
    // A refused name (taken, too long) must not take the look or description
    // made with it down too: those go again on their own.
    const rest = withoutName(edit);
    if (!rest) {
      refused.push(result.reason);
      continue;
    }
    const again = await send(rest);
    // The connection went: the whole edit stays for the next run, and its
    // refusal is told then, once, when the edit is settled.
    if (!again.ok && again.offline) break;
    refused.push(result.reason);
    if (again.ok) sent += 1;
    else refused.push(again.reason);
  }
  // Drop only what was handled exactly as it was read: an edit queued or
  // merged while this ran is kept for the next run.
  const handled = new Set(queue.slice(0, index).map((edit) => JSON.stringify(edit)));
  const remaining = (await readQueue(userId)).filter((edit) => !handled.has(JSON.stringify(edit)));
  await writeQueue(userId, remaining);
  return { sent, waiting: remaining.length, refused };
}
