import {
  reorderTemplateNodeTypesAction,
  updateTemplateAction,
  updateTemplateNodeTypeAction,
} from "@/app/actions/template-actions";
import { isUnreachable, orUnreachable } from "@/lib/server-reach";

/**
 * Template edits made while the connection is down.
 *
 * Intended UX: renaming a template, changing a Category's name or look, or
 * reordering Categories sticks on screen, survives a reload, and is sent by
 * itself when the connection is back. Edits to one template or Category merge
 * into one save. While an edit waits, newer ones join it instead of going
 * straight to the server, so an older value never lands last.
 *
 * Creating, copying, deleting and sharing still need the connection: they say
 * so, as before. The Home page can't open with no connection, so this covers a
 * connection that drops while the page is open.
 */

export type CategoryFields = Omit<Parameters<typeof updateTemplateNodeTypeAction>[0], "nodeTypeId">;

export type PendingTemplateEdit =
  | { kind: "template"; id: string; name: string }
  | { kind: "category"; id: string; fields: CategoryFields }
  | { kind: "order"; id: string; nodeTypeIds: string[] };

export type TemplateEditEnv = {
  updateTemplate: typeof updateTemplateAction;
  updateCategory: typeof updateTemplateNodeTypeAction;
  reorder: typeof reorderTemplateNodeTypesAction;
  onRefused?: (edit: PendingTemplateEdit, reason: string) => void;
};

export const TEMPLATE_EDIT_ACTIONS: TemplateEditEnv = {
  updateTemplate: updateTemplateAction,
  updateCategory: updateTemplateNodeTypeAction,
  reorder: reorderTemplateNodeTypesAction,
};

const KEY = "walkthru:pending-template-edits";

type Result = { ok: true; queued?: true } | { ok: false; reason: string };

const QUEUED = { ok: true, queued: true } as const;

function sameTarget(a: PendingTemplateEdit, b: PendingTemplateEdit) {
  return a.kind === b.kind && a.id === b.id;
}

function readAll(): PendingTemplateEdit[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return (parsed as PendingTemplateEdit[]).filter(
      (row) => row && typeof row.id === "string" && ["template", "category", "order"].includes(row.kind),
    );
  } catch {
    return [];
  }
}

function writeAll(rows: PendingTemplateEdit[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (rows.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

export function listPendingTemplateEdits(): PendingTemplateEdit[] {
  return readAll();
}

function merge(previous: PendingTemplateEdit, next: PendingTemplateEdit): PendingTemplateEdit {
  if (previous.kind === "category" && next.kind === "category") {
    return { ...next, fields: { ...previous.fields, ...next.fields } };
  }
  return next;
}

/** False when this device can't keep it. */
export function queueTemplateEdit(edit: PendingTemplateEdit): boolean {
  const rows = readAll();
  const index = rows.findIndex((row) => sameTarget(row, edit));
  if (index >= 0) rows[index] = merge(rows[index]!, edit);
  else rows.push(edit);
  return writeAll(rows);
}

function send(edit: PendingTemplateEdit, env: TemplateEditEnv): Promise<Result> {
  if (edit.kind === "template") return env.updateTemplate({ templateId: edit.id, name: edit.name });
  if (edit.kind === "category") return env.updateCategory({ nodeTypeId: edit.id, ...edit.fields });
  return env.reorder({ templateId: edit.id, nodeTypeIds: edit.nodeTypeIds });
}

/**
 * Saves a template edit, or keeps it on this device when the server can't be
 * reached. `queued` in the result means it is waiting here.
 */
export async function saveTemplateEdit(
  edit: PendingTemplateEdit,
  env: TemplateEditEnv = TEMPLATE_EDIT_ACTIONS,
): Promise<Result> {
  if (readAll().some((row) => sameTarget(row, edit)) && queueTemplateEdit(edit)) {
    void flushPendingTemplateEdits(env);
    return QUEUED;
  }
  const result = await orUnreachable(send(edit, env));
  if (isUnreachable(result) && queueTemplateEdit(edit)) return QUEUED;
  return result;
}

let running: Promise<number> | null = null;

/** Sends every waiting template edit. Resolves with how many landed. */
export function flushPendingTemplateEdits(env: TemplateEditEnv = TEMPLATE_EDIT_ACTIONS): Promise<number> {
  if (running) return running;
  running = flushOnce(env).finally(() => {
    running = null;
  });
  return running;
}

async function flushOnce(env: TemplateEditEnv): Promise<number> {
  let sent = 0;
  // Re-read each time: an edit may join while one is on its way.
  for (;;) {
    const edit = readAll()[0];
    if (!edit) break;
    const result = await orUnreachable(send(edit, env));
    if (isUnreachable(result)) break;
    const rows = readAll();
    const now = rows.find((row) => sameTarget(row, edit));
    if (now && JSON.stringify(now) !== JSON.stringify(edit)) continue;
    writeAll(rows.filter((row) => !sameTarget(row, edit)));
    if (result.ok) sent += 1;
    else env.onRefused?.(edit, result.reason);
  }
  return sent;
}
