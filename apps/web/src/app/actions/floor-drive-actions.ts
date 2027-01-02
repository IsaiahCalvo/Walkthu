"use server";

import { requireUser } from "@/lib/auth";
import { missingRowReason } from "@/lib/db-error-reason";
import type { DriveSource } from "@/lib/drive-source";
import { driveCall, isDriveError } from "@/lib/microsoft-drive";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

// Save back to OneDrive (flag `onedrive`, KAL-730): a floor whose
// plan was opened from OneDrive keeps a link to that file, and the marked-up
// PDF can be written back over it. The bytes go from the browser straight to
// Microsoft's upload link; these actions only read and keep the link.

export type FloorDriveLink = {
  floorId: string;
  name: string;
  webUrl: string | null;
  lastSavedAt: string | null;
  /** Save back on its own this many minutes after a change (KAL-754). */
  syncMinutes: number;
  /** Saving back on its own is off; a press still saves back. */
  syncOff: boolean;
};

export type FloorDriveFailure = {
  ok: false;
  reason: string;
  /** "not_connected" / "reconnect": connect Microsoft, then try again. "conflict": changed in OneDrive since. "gone": moved or deleted. */
  code?: string;
};

type LinkRow = {
  floor_id: string;
  walkthrough_id: string;
  drive_id: string;
  item_id: string;
  name: string;
  web_url: string | null;
  e_tag: string | null;
  c_tag: string | null;
  last_saved_at: string | null;
  sync_minutes: number | null;
  sync_off: boolean | null;
};

const LINK_COLUMNS = "floor_id,walkthrough_id,drive_id,item_id,name,web_url,e_tag,c_tag,last_saved_at,sync_minutes,sync_off";
const NOT_FOUND: FloorDriveFailure = { ok: false, reason: "Walkthrough not found." };

const clampMinutes = (value: unknown): number =>
  Number.isInteger(value) ? Math.min(1440, Math.max(1, value as number)) : 5;

const publicLink = (row: LinkRow): FloorDriveLink => ({
  floorId: row.floor_id,
  name: row.name,
  webUrl: row.web_url,
  lastSavedAt: row.last_saved_at,
  syncMinutes: clampMinutes(row.sync_minutes),
  syncOff: row.sync_off === true,
});

const text = (value: unknown, max: number): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= max ? value : null;

// Survey's server words name Survey; this is Walkthru.
function driveFailure(error: { error: string; code?: string }, name: string): FloorDriveFailure {
  const reason =
    error.code === "conflict"
      ? `Someone changed ${name} in OneDrive since Walkthru last saved it.`
      : error.code === "gone"
        ? `${name} was moved or deleted in OneDrive.`
        : error.code === "read_only"
          ? "Your Microsoft account can open this file but not change it."
          : error.code === "locked"
            ? "The file is locked or checked out in Microsoft 365."
            : error.error.replace(/\bSurvey\b/g, "Walkthru");
  return { ok: false, reason, ...(error.code ? { code: error.code } : {}) };
}

async function forWrite(walkthroughId: string) {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({ supabase, userId: user.id, walkthroughId, permission: "write" });
  return access ? { user, supabase } : null;
}

async function readLink(
  supabase: Awaited<ReturnType<typeof createClient>>,
  walkthroughId: string,
  floorId: string,
): Promise<{ row: LinkRow } | { row: null; why: FloorDriveFailure }> {
  const { data, error } = await supabase
    .from("floor_drive_links")
    .select(LINK_COLUMNS)
    .eq("walkthrough_id", walkthroughId)
    .eq("floor_id", floorId)
    .maybeSingle();
  if (data) return { row: data as LinkRow };
  const why = missingRowReason(error, "This floor has no OneDrive file to save back to.", "Couldn’t check this floor’s OneDrive file. Try again.");
  return { row: null, why: { ok: false, reason: why } };
}

/** Remembers the OneDrive file a new floor's plan was opened from. */
export async function linkFloorDriveAction(
  walkthroughId: string,
  floorId: string,
  source: DriveSource,
): Promise<{ ok: true } | FloorDriveFailure> {
  const loaded = await forWrite(walkthroughId);
  if (!loaded) return NOT_FOUND;
  const driveId = text(source?.driveId, 200);
  const itemId = text(source?.itemId, 200);
  const name = text(source?.name, 300);
  if (!driveId || !itemId || !name) return { ok: false, reason: "That OneDrive file can't be linked." };
  const { error } = await loaded.supabase.from("floor_drive_links").upsert(
    {
      floor_id: floorId,
      walkthrough_id: walkthroughId,
      drive_id: driveId,
      item_id: itemId,
      name,
      web_url: text(source.webUrl, 2000),
      e_tag: text(source.eTag, 300),
      c_tag: text(source.cTag, 300),
      linked_by: loaded.user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "floor_id" },
  );
  if (error) return { ok: false, reason: "Could not link the OneDrive file." };
  return { ok: true };
}

/** The walkthrough's floors that came from OneDrive. `ready` is false when the links can't be read. */
export async function floorDriveStatusAction(
  walkthroughId: string,
): Promise<{ ready: boolean; links: FloorDriveLink[] }> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("floor_drive_links").select(LINK_COLUMNS).eq("walkthrough_id", walkthroughId);
  if (error) return { ready: false, links: [] };
  return { ready: true, links: ((data ?? []) as LinkRow[]).map(publicLink) };
}

export type MyFloorDriveLink = FloorDriveLink & { walkthroughId: string; walkName: string };

/** Every floor this person linked to a OneDrive file, newest first (Settings > Sync, KAL-1088). */
export async function myFloorDriveLinksAction(): Promise<{ ok: true; links: MyFloorDriveLink[] } | FloorDriveFailure> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("floor_drive_links")
    .select(`${LINK_COLUMNS},walkthroughs!inner(name,deleted_at)`)
    .eq("linked_by", user.id)
    .is("walkthroughs.deleted_at", null)
    .order("updated_at", { ascending: false });
  if (error) return { ok: false, reason: "The server could not read them." };
  const rows = (data ?? []) as unknown as Array<LinkRow & { walkthroughs: { name: string | null } | null }>;
  return {
    ok: true,
    links: rows.map((row) => ({ ...publicLink(row), walkthroughId: row.walkthrough_id, walkName: row.walkthroughs?.name ?? "" })),
  };
}

/**
 * Opens an upload over the floor's OneDrive file. It is refused when someone
 * changed the file since Walkthru last read or wrote it, unless `force` (the
 * person chose to save over it). A rename or move keeps the content (cTag),
 * so it is no conflict: the upload opens with the file's new version.
 */
export async function openFloorSaveBackAction(
  walkthroughId: string,
  floorId: string,
  { force = false }: { force?: boolean } = {},
): Promise<{ ok: true; uploadUrl: string } | FloorDriveFailure> {
  const loaded = await forWrite(walkthroughId);
  if (!loaded) return NOT_FOUND;
  const { supabase } = loaded;
  const link = await readLink(supabase, walkthroughId, floorId);
  if (!link.row) return link.why;
  const { row } = link;

  const replace = (eTag: string | null) =>
    driveCall<{ uploadUrl?: string }>(supabase, "driveReplace", {
      kind: "pdf",
      driveId: row.drive_id,
      itemId: row.item_id,
      ...(eTag ? { eTag } : {}),
    });

  let opened = await replace(force ? null : row.e_tag);
  if (isDriveError(opened) && opened.code === "conflict" && row.c_tag) {
    const now = await driveCall<{ eTag?: string | null; cTag?: string | null; name?: string }>(supabase, "driveOpen", {
      driveId: row.drive_id,
      itemId: row.item_id,
    });
    if (isDriveError(now)) return driveFailure(now, row.name);
    if (now.cTag && now.cTag === row.c_tag) {
      await supabase
        .from("floor_drive_links")
        .update({ e_tag: now.eTag ?? null, name: text(now.name, 300) ?? row.name, updated_at: new Date().toISOString() })
        .eq("floor_id", floorId);
      opened = await replace(now.eTag ?? null);
    }
  }
  if (isDriveError(opened)) return driveFailure(opened, row.name);
  if (!opened.uploadUrl) return { ok: false, reason: "Microsoft did not open an upload." };
  return { ok: true, uploadUrl: opened.uploadUrl };
}

/** Keeps the version Microsoft answered after a save back, so the next one checks against it. */
export async function floorSavedBackAction(
  walkthroughId: string,
  floorId: string,
  item: { eTag?: string; cTag?: string; name?: string; webUrl?: string },
): Promise<{ ok: true; link: FloorDriveLink } | FloorDriveFailure> {
  const loaded = await forWrite(walkthroughId);
  if (!loaded) return NOT_FOUND;
  const link = await readLink(loaded.supabase, walkthroughId, floorId);
  if (!link.row) return link.why;
  const { row } = link;
  const now = new Date().toISOString();
  const update = {
    e_tag: text(item?.eTag, 300),
    c_tag: text(item?.cTag, 300),
    name: text(item?.name, 300) ?? row.name,
    web_url: text(item?.webUrl, 2000) ?? row.web_url,
    last_saved_at: now,
    last_saved_by: loaded.user.id,
    updated_at: now,
  };
  const { error } = await loaded.supabase.from("floor_drive_links").update(update).eq("floor_id", floorId);
  if (error) return { ok: false, reason: "Saved in OneDrive, but Walkthru could not note it. The next save back will ask first." };
  return { ok: true, link: publicLink({ ...row, ...update }) };
}

/** How often a floor saves back on its own, or that it doesn't (KAL-754). */
export async function floorDriveSettingsAction(
  walkthroughId: string,
  floorId: string,
  settings: { syncMinutes?: number; syncOff?: boolean },
): Promise<{ ok: true; link: FloorDriveLink } | FloorDriveFailure> {
  const loaded = await forWrite(walkthroughId);
  if (!loaded) return NOT_FOUND;
  const link = await readLink(loaded.supabase, walkthroughId, floorId);
  if (!link.row) return link.why;
  const { row } = link;
  const update: { updated_at: string; sync_minutes?: number; sync_off?: boolean } = { updated_at: new Date().toISOString() };
  if (Number.isInteger(settings?.syncMinutes)) update.sync_minutes = clampMinutes(settings.syncMinutes);
  if (typeof settings?.syncOff === "boolean") update.sync_off = settings.syncOff;
  const { error } = await loaded.supabase.from("floor_drive_links").update(update).eq("floor_id", floorId);
  if (error) return { ok: false, reason: "Could not change saving back. Try again." };
  return { ok: true, link: publicLink({ ...row, ...update }) };
}

/** Stops saving back. The OneDrive file stays. */
export async function unlinkFloorDriveAction(walkthroughId: string, floorId: string): Promise<{ ok: true } | FloorDriveFailure> {
  const loaded = await forWrite(walkthroughId);
  if (!loaded) return NOT_FOUND;
  const { error } = await loaded.supabase
    .from("floor_drive_links")
    .delete()
    .eq("walkthrough_id", walkthroughId)
    .eq("floor_id", floorId);
  if (error) return { ok: false, reason: "Could not stop saving back. Try again." };
  return { ok: true };
}
