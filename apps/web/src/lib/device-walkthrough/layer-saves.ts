"use client";

// The viewer's save calls (KAL-666). A walkthrough in an account saves
// through its server action, as before. A no-account file kept on this
// device saves to the browser's storage and never calls the server: a
// server action would send a signed-out visitor to the sign-in page.
// One file per kind of save, so each pulls in only its own server action.

import {
  loadAnnotationLayersAction as loadAnnotationLayersOnServer,
  saveAnnotationLayersAction as saveAnnotationLayersOnServer,
  type AnnotationLayersResult,
} from "@/app/actions/annotation-layer-actions";
import type { AnnotationLayerState } from "@/lib/annotation-layers";
import { applyLayers, readLayers } from "./model";
import { isDeviceWalkthrough } from "./registry";
import { readDeviceWalkthrough, updateDeviceWalkthrough } from "./store";

const NOT_KEPT = "This change could not be kept on this device.";

export async function loadAnnotationLayersAction(input: {
  walkthroughId: string;
}): Promise<AnnotationLayersResult> {
  if (!isDeviceWalkthrough(input?.walkthroughId)) return loadAnnotationLayersOnServer(input);
  const file = await readDeviceWalkthrough(input.walkthroughId);
  return file ? readLayers(file) : { ok: false, reason: "Could not load layers." };
}

export async function saveAnnotationLayersAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  layers: AnnotationLayerState;
}): Promise<AnnotationLayersResult> {
  if (!isDeviceWalkthrough(input?.walkthroughId)) return saveAnnotationLayersOnServer(input);
  const saved = await updateDeviceWalkthrough(input.walkthroughId, (file) => applyLayers(file, input));
  return saved ?? { ok: false, reason: NOT_KEPT };
}
