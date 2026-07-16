"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import {
  resolveWalkthroughAccess,
  type WalkthroughAccess,
} from "@/lib/walkthrough-access";
import { createClient } from "@/utils/supabase/server";

export type RenameWalkthroughResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export type DeleteWalkthroughsResult =
  | { ok: true; deleted: number }
  | { ok: false; reason: string };

const DELETE_ACCESS_CONCURRENCY = 8;

export async function renameWalkthroughAction(input: {
  walkthroughId: string;
  name: string;
}): Promise<RenameWalkthroughResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const trimmed = input.name.trim();
  if (!trimmed) {
    return { ok: false, reason: "Name cannot be blank." };
  }
  if (trimmed.length > 200) {
    return { ok: false, reason: "Name is too long (max 200 chars)." };
  }
  // Defensive: strip ASCII control chars (0x00–0x1F) other than space.
  // Tab/newline in a title input would either be sanitized by the browser
  // <input type="text"> or — if synthesized via the Server Action call —
  // need to be rejected here. The character-class form `[\x00-\x1f]` covers
  // the entire C0 control range WITHOUT rejecting hyphens (an early draft
  // wrote `[-\x1f]` which collapsed to "hyphen OR \x1f" and rejected real
  // walkthrough names like "Collier NYC - 120 East 23rd Street").
  // (no-control-regex is not enabled by the project's eslint config; no
  // disable directive needed.)
  if (/[\x00-\x1f]/.test(trimmed)) {
    return { ok: false, reason: "Name contains invalid characters." };
  }

  const { data, error } = await supabase
    .from("walkthroughs")
    .update({ name: trimmed })
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .select("updated_at")
    .single();

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
  }

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true, updatedAt: data.updated_at };
}

export async function deleteWalkthroughsAction(
  ids: string[],
): Promise<DeleteWalkthroughsResult> {
  await requireUser();
  const supabase = await createClient();

  if (!Array.isArray(ids) || ids.length === 0) {
    return { ok: true, deleted: 0 };
  }

  const accessResults: Array<WalkthroughAccess | null> = [];
  try {
    const uniqueIds = [...new Set(ids)];
    for (
      let offset = 0;
      offset < uniqueIds.length;
      offset += DELETE_ACCESS_CONCURRENCY
    ) {
      accessResults.push(
        ...(await Promise.all(
          uniqueIds
            .slice(offset, offset + DELETE_ACCESS_CONCURRENCY)
            .map((walkthroughId) =>
              resolveWalkthroughAccess({ supabase, walkthroughId }),
            ),
        )),
      );
    }
  } catch {
    return { ok: false, reason: "Could not verify walkthrough access." };
  }

  const manageableIds = accessResults.flatMap((access) =>
    access?.canManage ? [access.walkthroughId] : [],
  );
  if (manageableIds.length === 0) {
    return { ok: true, deleted: 0 };
  }

  // The database boundary snapshots every exact Storage path into the durable
  // cleanup queue before any parent FK cascade can erase source metadata.
  const { data: deleted, error: delErr } = await supabase.rpc(
    "delete_walkthroughs_with_cleanup",
    { p_walkthrough_ids: manageableIds },
  );

  if (delErr) {
    return { ok: false, reason: delErr.message };
  }

  revalidatePath("/");
  return { ok: true, deleted: deleted?.length ?? 0 };
}
