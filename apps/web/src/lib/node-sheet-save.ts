import "server-only";

import { unreachableReason } from "@/lib/server-reach";
import { randomUUID } from "node:crypto";
import { NODE_LOCATION_MAX, normalizeSuiteText } from "@walkthrough/shared";
import { findActiveWalkthroughRecording } from "@/lib/active-recording";
import { dbErrorReason } from "@/lib/db-error-reason";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import type { createClient } from "@/utils/supabase/server";

// What an Excel sync saves, one call for each Node or Note. The sync has
// already checked that this person may edit the walk and that a Category is
// one of its own; updateNodeAction would check both again for every row, and
// Cloudflare stops a request at 50 calls (KAL-979).

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Saved = { ok: true } | { ok: false; reason: string };

const unreachable = (): Saved => ({ ok: false, reason: unreachableReason() });

export async function saveSheetFields({ supabase, walkthroughId, nodeId, patch }: {
  supabase: Supabase;
  walkthroughId: string;
  nodeId: string;
  patch: { title?: string; location?: string; nodeTypeId?: string | null };
}): Promise<Saved> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const title = patch.title.trim();
    if (title.length > 200) return { ok: false, reason: "Title too long (max 200)." };
    row.title = title || "Untitled node";
  }
  if (patch.location !== undefined) {
    const location = normalizeSuiteText(patch.location, "Location", NODE_LOCATION_MAX);
    if (!location.ok) return { ok: false, reason: location.reason };
    row.location = location.value;
  }
  if (patch.nodeTypeId !== undefined) row.node_type_id = patch.nodeTypeId;
  try {
    const { data, error } = await supabase.from("nodes").update(row)
      .eq("id", nodeId).eq("walkthrough_id", walkthroughId).is("deleted_at", null)
      .select("id").maybeSingle();
    if (error) return { ok: false, reason: dbErrorReason(error, "Couldn't save the node. Try again.") };
    return data ? { ok: true } : { ok: false, reason: "Node not found." };
  } catch {
    return unreachable();
  }
}

/** Saves Notes the way upsertNodeNotesAction does, asking once for a recording under way. */
export function sheetNoteSaver({ supabase, userId, walkthroughId }: {
  supabase: Supabase;
  userId: string;
  walkthroughId: string;
}): (nodeId: string, text: string) => Promise<Saved> {
  let recording: ReturnType<typeof findActiveWalkthroughRecording> | null = null;
  return async (nodeId, text) => {
    try {
      recording ??= findActiveWalkthroughRecording(supabase, walkthroughId);
      const { data, error } = await createSupabaseAdminClient().rpc("upsert_walkthrough_note_content", {
        p_actor_id: userId,
        p_walkthrough_id: walkthroughId,
        p_node_id: nodeId,
        p_text: text,
        p_input_kind: "typed",
        p_created_during_recording_id: (await recording)?.id ?? null,
        p_client_id: randomUUID(),
      });
      return error || !(Array.isArray(data) ? data[0] : data)
        ? { ok: false, reason: "Could not save notes." }
        : { ok: true };
    } catch {
      return unreachable();
    }
  };
}
