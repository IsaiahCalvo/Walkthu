"use server";

import { getCurrentUser } from "@/lib/auth";
import { normalizeLayerState, type AnnotationLayerState } from "@/lib/annotation-layers";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

// Markup layers (Nightly, flag "layers"): the layer list lives on the
// walkthrough in annotation_layers, with a revision so two windows can't
// overwrite each other unseen. Each mark names its layer in stroke.layerId.

export type AnnotationLayersResult =
  | { ok: true; layers: AnnotationLayerState; revision: number }
  | { ok: false; conflict: true; layers: AnnotationLayerState; revision: number }
  | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readRevision(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export async function loadAnnotationLayersAction(input: {
  walkthroughId: string;
}): Promise<AnnotationLayersResult> {
  if (typeof input?.walkthroughId !== "string" || !UUID.test(input.walkthroughId)) {
    return { ok: false, reason: "Invalid walkthrough." };
  }
  // A guest on a shared link has no account: no redirect, just no layers.
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "Sign in to see layers." };
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "You cannot open this walkthrough." };
  const { data, error } = await supabase
    .from("walkthroughs")
    .select("annotation_layers,annotation_layers_revision")
    .eq("id", input.walkthroughId)
    .maybeSingle();
  // Before the database change lands the columns are missing: the caller
  // keeps the one default layer.
  if (error || !data) return { ok: false, reason: "Could not load layers." };
  const row = data as { annotation_layers?: unknown; annotation_layers_revision?: unknown };
  return {
    ok: true,
    layers: normalizeLayerState(row.annotation_layers),
    revision: readRevision(row.annotation_layers_revision) ?? 0,
  };
}

export async function saveAnnotationLayersAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  layers: AnnotationLayerState;
}): Promise<AnnotationLayersResult> {
  if (
    typeof input?.walkthroughId !== "string" ||
    !UUID.test(input.walkthroughId) ||
    readRevision(input.expectedRevision) === null ||
    !input.layers ||
    typeof input.layers !== "object"
  ) {
    return { ok: false, reason: "Invalid layers." };
  }
  const layers = normalizeLayerState(input.layers);
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "Sign in to change layers." };
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "You cannot change layers in this walkthrough." };
  const { data, error } = await supabase.rpc("save_walkthrough_annotation_layers", {
    p_walkthrough_id: input.walkthroughId,
    p_expected_revision: input.expectedRevision,
    p_layers: layers,
  });
  if (error) return { ok: false, reason: "Could not save layers. Try again." };
  const result = data as { status?: unknown; revision?: unknown; layers?: unknown } | null;
  const revision = readRevision(result?.revision);
  if (revision === null) return { ok: false, reason: "Could not confirm layers. Reload and try again." };
  const saved = normalizeLayerState(result?.layers);
  if (result?.status === "conflict") return { ok: false, conflict: true, layers: saved, revision };
  if (result?.status !== "saved") return { ok: false, reason: "Could not confirm layers. Reload and try again." };
  return { ok: true, layers: saved, revision };
}
