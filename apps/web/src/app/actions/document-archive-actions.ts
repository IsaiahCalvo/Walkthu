"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { getArchivedWalkthroughs, type ArchivedWalkthrough } from "@/lib/walkthrough-read-model/archived";
import { planConfigFor } from "@/lib/account-plan";
import { createClient } from "@/utils/supabase/server";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function listArchivedDocuments(): Promise<ArchivedWalkthrough[]> {
  const user = await getCurrentUser();
  if (!user || user.isGuest) throw new Error("Sign in to view Archive.");
  return getArchivedWalkthroughs(user.id);
}

export async function setDocumentArchived(
  id: string,
  archived: boolean,
): Promise<{ ok: true } | { ok: false; reason?: string }> {
  const user = await getCurrentUser();
  if (!user || user.isGuest || typeof id !== "string" || !UUID.test(id) || typeof archived !== "boolean") {
    return { ok: false };
  }
  const db = await createClient();
  // Archive doesn't count against the Free plan, so coming back must (as a
  // template's restore does).
  const limit = planConfigFor(user.accountPlan ?? "free").activeWalkthroughLimit;
  if (!archived && limit !== null) {
    const { count, error } = await db.from("walkthroughs").select("id", { count: "exact", head: true })
      .eq("owner_id", user.id).is("deleted_at", null).is("archived_at", null);
    if (error) return { ok: false };
    if ((count ?? 0) >= limit) {
      return { ok: false, reason: `Free accounts are limited to ${limit} active documents. Upgrade to Pro for unlimited documents.` };
    }
  }
  const { data, error } = await db.from("walkthroughs").update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id).eq("owner_id", user.id).is("deleted_at", null).select("id").maybeSingle();
  if (error || !data) return { ok: false };
  revalidatePath("/");
  return { ok: true };
}
