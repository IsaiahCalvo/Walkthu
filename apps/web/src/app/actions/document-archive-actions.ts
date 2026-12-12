"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function listArchivedDocuments() {
  const user = await getCurrentUser();
  if (!user || user.isGuest) throw new Error("Sign in to view Archive.");
  const db = await createClient();
  const { data, error } = await db.from("walkthroughs").select("id,name,archived_at")
    .eq("owner_id", user.id).is("deleted_at", null).not("archived_at", "is", null)
    .order("archived_at", { ascending: false }).order("id");
  if (error) throw new Error("Could not load Archive.");
  return data as { id: string; name: string; archived_at?: string | null }[];
}

export async function setDocumentArchived(id: string, archived: boolean) {
  const user = await getCurrentUser();
  if (!user || user.isGuest || typeof id !== "string" || !UUID.test(id) || typeof archived !== "boolean") {
    return { ok: false as const };
  }
  const db = await createClient();
  const { data, error } = await db.from("walkthroughs").update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id).eq("owner_id", user.id).is("deleted_at", null).select("id").maybeSingle();
  if (error || !data) return { ok: false as const };
  revalidatePath("/");
  return { ok: true as const };
}
