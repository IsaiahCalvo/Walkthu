"use client";

import { deleteMediaAction } from "@/app/actions/media-actions";

/**
 * Voice clips (pin-audio.ts). A clip's row is made before the file goes up, so it shows on the walk as
 * soon as both are there. When a later step fails, the person is told it did
 * not upload and the file goes up again: the first copy must go, or the walk
 * gets it twice. With no connection that delete fails too, so its id waits
 * here and is deleted before anything else is sent.
 */
const KEY = "walkthru.media-leftovers";

function read(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function write(ids: string[]) {
  try {
    if (ids.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* this browser keeps nothing */
  }
}

/** Takes back the server's copy of an upload that is being reported as failed. */
export async function discardUpload(mediaAssetId: string): Promise<void> {
  write([...read().filter((id) => id !== mediaAssetId), mediaAssetId]);
  await clearMediaLeftovers();
}

/** Deletes every copy still to be taken back. Stops at the first lost connection. */
export async function clearMediaLeftovers(): Promise<void> {
  for (const id of read()) {
    const answer = await deleteMediaAction({ mediaAssetId: id }).catch(() => null);
    if (!answer) return;
    // Any other refusal is the server having a bad moment: ask again later.
    if (!answer.ok && answer.reason !== "Media not found.") continue;
    write(read().filter((kept) => kept !== id));
  }
}
