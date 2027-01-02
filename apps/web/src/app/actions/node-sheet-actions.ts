"use server";

import { requireUser } from "@/lib/auth";
import { dbErrorReason } from "@/lib/db-error-reason";
import { driveCall, driveHttpError, isDriveError, SAVE_FOLDER } from "@/lib/microsoft-drive";
import { safeHttpsUrl } from "@/lib/safe-https-url";
import { nodeListFileName } from "@/lib/node-list-export";
import {
  appSheetRows,
  EDITABLE_FIELDS,
  FIELD_LABEL,
  planSheetSync,
  plainTextToNoteDoc,
  readSheetRows,
  sheetMatches,
  withoutFailedWrites,
  type Baseline,
  type EditableField,
  type SheetWrite,
} from "@/lib/node-sheet-sync";
import { readNodeSheet, writeNodeSheet } from "@/lib/node-sheet-workbook";
import { saveSheetFields, sheetNoteSaver } from "@/lib/node-sheet-save";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/server";

export type NodeSheetLink = {
  name: string;
  webUrl: string | null;
  lastSyncedAt: string | null;
};

export type NodeSheetFailure = {
  ok: false;
  reason: string;
  /** "not_connected" / "reconnect": connect Microsoft, then try again. */
  code?: string;
};

export type NodeSheetSyncResult =
  | {
      ok: true;
      link: NodeSheetLink;
      /** Cells brought in from Excel. */
      broughtIn: number;
      /** Cells changed on both sides; Walkthru's value stayed. */
      clashes: { node: string; field: string }[];
      /** Excel changes Walkthru could not save, with why. */
      refused: { node: string; field: string; reason: string }[];
      /** Rows typed in Excel with no Walkthru node; kept as they are. */
      keptRows: number;
      /** The Walkthru id column was gone, so nothing came in. */
      idColumnMissing?: boolean;
      /** Excel changes still to bring in: sync again until this is gone. */
      more?: number;
    }
  | NodeSheetFailure;

type LinkRow = {
  walkthrough_id: string;
  drive_id: string;
  item_id: string;
  name: string;
  web_url: string | null;
  e_tag: string | null;
  baseline: Baseline | null;
  last_synced_at: string | null;
};

type UploadedItem = {
  id?: string;
  name?: string;
  webUrl?: string;
  eTag?: string;
  parentReference?: { driveId?: string };
};

const LINK_COLUMNS = "walkthrough_id,drive_id,item_id,name,web_url,e_tag,baseline,last_synced_at";
// Cloudflare stops a request at 50 calls (KAL-979). Reading the walk and the
// workbook, and writing the workbook, take up to 28; each saved Node or Note
// is one more.
const SAVES_PER_SYNC = 18;
const OFFLINE = "Could not reach Microsoft. Check your connection.";

const publicLink = (row: Pick<LinkRow, "name" | "web_url" | "last_synced_at">): NodeSheetLink => ({
  name: row.name,
  webUrl: safeHttpsUrl(row.web_url),
  lastSyncedAt: row.last_synced_at,
});

// Survey's server words name Survey; this is Walkthru.
/** Whether there is a workbook could not be read: no code, so a timed sync tries again. */
const linkUnread = (error: { message?: string }): NodeSheetFailure => ({
  ok: false,
  reason: dbErrorReason(error, "Couldn’t check the Excel workbook. Try again."),
});

function driveFailure(error: { error: string; code?: string }): NodeSheetFailure {
  const reason =
    error.code === "conflict"
      ? "Someone saved the workbook while Walkthru was syncing. Sync again."
      : error.code === "gone"
        ? "The workbook was moved or deleted in OneDrive. Stop syncing, then make a new one."
        : error.code === "read_only"
          ? "Your Microsoft account can open this workbook but not change it."
          : error.code === "locked"
            ? "The workbook is checked out in OneDrive. Try again in a moment."
            : error.error.replace(/\bSurvey\b/g, "Walkthru");
  return { ok: false, reason, ...(error.code ? { code: error.code } : {}) };
}

async function putBytes(uploadUrl: string, bytes: Uint8Array): Promise<UploadedItem | NodeSheetFailure> {
  try {
    const total = bytes.byteLength;
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Range": `bytes 0-${Math.max(total - 1, 0)}/${total}` },
      body: bytes as unknown as BodyInit,
    });
    const failure = driveHttpError(response.status);
    if (failure) return driveFailure(failure);
    if (!response.ok) return { ok: false, reason: `OneDrive did not take the workbook (${response.status}).` };
    return ((await response.json().catch(() => null)) ?? {}) as UploadedItem;
  } catch {
    return { ok: false, reason: OFFLINE };
  }
}

async function loadForSheet(walkthroughId: string) {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({ supabase, userId: user.id, walkthroughId, permission: "write" });
  if (!access) return null;
  const details = await getWalkthroughDetails(walkthroughId, { detailLevel: "full" });
  if (!details) return null;
  return { user, supabase, details };
}

/** Location is only in Walkthru where the `suite` flag loads it. */
function editableFor(details: object): EditableField[] {
  return EDITABLE_FIELDS.filter((field) => field !== "location" || "pageLocations" in details);
}

/** ready false: the database can't keep a link yet, so the menu leaves the item out. */
export async function nodeSheetStatusAction(
  walkthroughId: string,
): Promise<{ ready: boolean; link: NodeSheetLink | null }> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("node_sheet_links")
    .select(LINK_COLUMNS)
    .eq("walkthrough_id", walkthroughId)
    .maybeSingle();
  if (error) return { ready: false, link: null };
  return { ready: true, link: data ? publicLink(data as LinkRow) : null };
}

export type MyNodeSheetLink = NodeSheetLink & { walkthroughId: string; walkName: string };

/** Every live workbook this person started, newest first (Settings, Connected services, KAL-1088). */
export async function myNodeSheetLinksAction(): Promise<{ ok: true; links: MyNodeSheetLink[] } | NodeSheetFailure> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("node_sheet_links")
    .select(`${LINK_COLUMNS},walkthroughs!inner(name,deleted_at)`)
    .eq("linked_by", user.id)
    .is("walkthroughs.deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) return { ok: false, reason: "The server could not read them." };
  const rows = (data ?? []) as unknown as Array<LinkRow & { walkthroughs: { name: string | null } | null }>;
  return { ok: true, links: rows.map((row) => ({ ...publicLink(row), walkthroughId: row.walkthrough_id, walkName: row.walkthroughs?.name ?? "" })) };
}

/** Makes the workbook in OneDrive › Walkthru and links it to the walkthrough. */
export async function linkNodeSheetAction(walkthroughId: string, destination?: { folder: string; name: string }): Promise<NodeSheetSyncResult> {
  const loaded = await loadForSheet(walkthroughId);
  if (!loaded) return { ok: false, reason: "Walkthrough not found." };
  const { user, supabase, details } = loaded;
  const { data: existing, error: existingError } = await supabase
    .from("node_sheet_links")
    .select("walkthrough_id")
    .eq("walkthrough_id", walkthroughId)
    .maybeSingle();
  if (existingError) return linkUnread(existingError);
  if (existing) return { ok: false, reason: "This walkthrough already has a live Excel workbook." };

  const app = appSheetRows(details);
  const plan = planSheetSync({ app, sheet: null, baseline: {} });
  const bytes = await writeNodeSheet(plan.rows);
  const title = destination?.name ?? nodeListFileName(details.name).replace(/\.csv$/, ".xlsx");
  if (!/\.xlsx$/i.test(title)) return { ok: false, reason: "Give the workbook an .xlsx name." };
  const made = await driveCall<{ uploadUrl?: string }>(supabase, "driveCreate", { folder: destination?.folder ?? SAVE_FOLDER, title });
  if (isDriveError(made)) return driveFailure(made);
  if (!made.uploadUrl) return { ok: false, reason: "Microsoft did not open an upload." };
  const item = await putBytes(made.uploadUrl, bytes);
  if ("ok" in item) return item;
  if (!item.id || !item.parentReference?.driveId) return { ok: false, reason: "OneDrive saved the workbook but did not say where." };

  const row = {
    walkthrough_id: walkthroughId,
    drive_id: item.parentReference.driveId,
    item_id: item.id,
    name: item.name || title,
    web_url: item.webUrl ?? null,
    e_tag: item.eTag ?? null,
    baseline: plan.nextBaseline,
    linked_by: user.id,
    last_synced_at: new Date().toISOString(),
    last_synced_by: user.id,
  };
  const { error } = await supabase.from("node_sheet_links").insert(row);
  if (error) {
    return { ok: false, reason: "Microsoft saved the workbook, but Walkthru could not link it." };
  }
  return { ok: true, link: publicLink(row), broughtIn: 0, clashes: [], refused: [], keptRows: 0 };
}

/** Brings in what changed in Excel, then writes the workbook again from Walkthru. */
export async function syncNodeSheetAction(walkthroughId: string): Promise<NodeSheetSyncResult> {
  const loaded = await loadForSheet(walkthroughId);
  if (!loaded) return { ok: false, reason: "Walkthrough not found." };
  const { user, supabase, details } = loaded;
  const { data: linkData, error: linkError } = await supabase
    .from("node_sheet_links")
    .select(LINK_COLUMNS)
    .eq("walkthrough_id", walkthroughId)
    .maybeSingle();
  if (linkError) return linkUnread(linkError);
  const link = linkData as LinkRow | null;
  if (!link) return { ok: false, reason: "This walkthrough has no live Excel workbook." };

  const opened = await driveCall<{ downloadUrl?: string; eTag?: string | null }>(supabase, "driveOpen", {
    kind: "xlsx",
    driveId: link.drive_id,
    itemId: link.item_id,
  });
  if (isDriveError(opened)) return driveFailure(opened);
  if (!opened.downloadUrl) return { ok: false, reason: "Microsoft did not give a download link for the workbook." };
  let existing: ArrayBuffer;
  try {
    const response = await fetch(opened.downloadUrl);
    const failure = driveHttpError(response.status);
    if (failure) return driveFailure(failure);
    if (!response.ok) return { ok: false, reason: `OneDrive did not send the workbook (${response.status}).` };
    existing = await response.arrayBuffer();
  } catch {
    return { ok: false, reason: OFFLINE };
  }
  let table: unknown[][] | null;
  try {
    table = await readNodeSheet(existing);
  } catch {
    return { ok: false, reason: "Walkthru could not read the workbook. Is it still an Excel file?" };
  }
  const sheet = table ? readSheetRows(table) : null;

  const app = appSheetRows(details);
  const categoryIds = new Map<string, string[]>();
  for (const category of details.nodeTypes) {
    const name = category.name.trim();
    categoryIds.set(name, [...(categoryIds.get(name) ?? []), category.id]);
  }
  const titleOf = new Map(app.map((row) => [row.id, row.title]));
  let plan = planSheetSync({ app, sheet, baseline: link.baseline ?? {}, editable: editableFor(details) });

  const failed: SheetWrite[] = [];
  const refused: { node: string; field: string; reason: string }[] = [];
  for (const cell of plan.locked) {
    refused.push({ node: titleOf.get(cell.nodeId) ?? "A node", field: FIELD_LABEL[cell.field], reason: "This note has formatting. Change it in Walkthru." });
  }
  const byNode = new Map<string, SheetWrite[]>();
  for (const write of plan.writes) byNode.set(write.nodeId, [...(byNode.get(write.nodeId) ?? []), write]);
  const saveNote = sheetNoteSaver({ supabase, userId: user.id, walkthroughId });
  let saves = 0;
  let handled = 0;
  for (const [nodeId, writes] of byNode) {
    if (saves >= SAVES_PER_SYNC) break;
    handled += writes.length;
    const category = writes.find((write) => write.field === "category");
    const categoryMatches = category?.value ? categoryIds.get(category.value) : undefined;
    if (category?.value && categoryMatches?.length !== 1) {
      failed.push(category);
      refused.push({ node: titleOf.get(nodeId) ?? "A node", field: "Category", reason: "Use the exact name of one existing Walkthru category." });
    }
    const fields = writes.filter((w) => w.field !== "notes" && !failed.includes(w));
    if (fields.length) {
      const patch: { title?: string; location?: string; nodeTypeId?: string | null } = {};
      for (const w of fields) {
        if (w.field === "category") patch.nodeTypeId = categoryMatches?.[0] ?? null;
        else if (w.field === "title" || w.field === "location") patch[w.field] = w.value;
      }
      saves += 1;
      const saved = await saveSheetFields({ supabase, walkthroughId, nodeId, patch });
      if (!saved.ok) {
        failed.push(...fields);
        for (const w of fields) refused.push({ node: titleOf.get(nodeId) ?? "A node", field: FIELD_LABEL[w.field], reason: saved.reason });
      }
    }
    const note = writes.find((w) => w.field === "notes");
    if (note) {
      saves += 1;
      const saved = await saveNote(nodeId, plainTextToNoteDoc(note.value));
      if (!saved.ok) {
        failed.push(note);
        refused.push({ node: titleOf.get(nodeId) ?? "A node", field: FIELD_LABEL.notes, reason: saved.reason });
      }
    }
  }
  if (handled < plan.writes.length) {
    // The workbook and the link stay as they are, so the next sync finds
    // exactly what is left.
    return {
      ok: true, link: publicLink(link), broughtIn: handled - failed.length,
      clashes: [], refused, keptRows: 0, more: plan.writes.length - handled,
    };
  }
  plan = withoutFailedWrites(app, plan, failed);
  const summary = {
    broughtIn: plan.writes.length,
    clashes: plan.clashes.map((c) => ({ node: titleOf.get(c.nodeId) ?? "A node", field: FIELD_LABEL[c.field] })),
    refused,
    keptRows: plan.keptRows.length,
    ...(table && !sheet ? { idColumnMissing: true } : {}),
  };

  if (sheetMatches(table, [...plan.rows, ...plan.keptRows])) {
    // Nothing to write. Keep the file's tag, so the next check sees no change.
    const now = new Date().toISOString();
    await supabase
      .from("node_sheet_links")
      .update({ baseline: plan.nextBaseline, e_tag: opened.eTag ?? link.e_tag, last_synced_at: now, last_synced_by: user.id, updated_at: now })
      .eq("walkthrough_id", walkthroughId);
    return { ok: true, link: publicLink({ name: link.name, web_url: link.web_url, last_synced_at: now }), ...summary };
  }

  if (!opened.eTag) return { ok: false, reason: "Microsoft did not provide a workbook version. Sync again.", code: "conflict" };
  const bytes = await writeNodeSheet([...plan.rows, ...plan.keptRows], { bytes: existing, from: plan.from });
  const session = await driveCall<{ uploadUrl?: string }>(supabase, "driveReplace", {
    driveId: link.drive_id,
    itemId: link.item_id,
    eTag: opened.eTag,
  });
  if (isDriveError(session)) return driveFailure(session);
  if (!session.uploadUrl) return { ok: false, reason: "Microsoft did not open an upload." };
  const item = await putBytes(session.uploadUrl, bytes);
  if ("ok" in item) return item;

  const now = new Date().toISOString();
  const update = {
    baseline: plan.nextBaseline,
    e_tag: item.eTag ?? null,
    name: item.name || link.name,
    web_url: item.webUrl ?? link.web_url,
    last_synced_at: now,
    last_synced_by: user.id,
    updated_at: now,
  };
  await supabase.from("node_sheet_links").update(update).eq("walkthrough_id", walkthroughId);
  return {
    ok: true,
    link: publicLink({ name: update.name, web_url: update.web_url, last_synced_at: now }),
    ...summary,
  };
}

/**
 * Has someone changed the workbook since Walkthru last synced it? A light
 * check for the timer: it reads only the link row and asks Microsoft for the
 * file's tag, and downloads nothing.
 */
export async function nodeSheetChangedAction(walkthroughId: string): Promise<{ ok: true; changed: boolean } | NodeSheetFailure> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("node_sheet_links")
    .select("drive_id,item_id,e_tag")
    .eq("walkthrough_id", walkthroughId)
    .maybeSingle();
  if (error) return linkUnread(error);
  const link = data as Pick<LinkRow, "drive_id" | "item_id" | "e_tag"> | null;
  if (!link) return { ok: false, reason: "This walkthrough has no live Excel workbook.", code: "unlinked" };
  const opened = await driveCall<{ eTag?: string | null }>(supabase, "driveOpen", {
    kind: "xlsx",
    driveId: link.drive_id,
    itemId: link.item_id,
  });
  if (isDriveError(opened)) return driveFailure(opened);
  return { ok: true, changed: !link.e_tag || !opened.eTag || opened.eTag !== link.e_tag };
}

/** Stops syncing. The workbook stays in OneDrive. */
export async function unlinkNodeSheetAction(walkthroughId: string): Promise<{ ok: true } | NodeSheetFailure> {
  const loaded = await loadForSheet(walkthroughId);
  if (!loaded) return { ok: false, reason: "Walkthrough not found." };
  const { error } = await loaded.supabase.from("node_sheet_links").delete().eq("walkthrough_id", walkthroughId);
  if (error) return { ok: false, reason: "Could not stop syncing. Try again." };
  return { ok: true };
}
