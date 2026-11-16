"use client";

// The viewer's save calls (KAL-666). A walkthrough in an account saves
// through its server action, as before. A no-account file kept on this
// device saves to the browser's storage and never calls the server: a
// server action would send a signed-out visitor to the sign-in page.
// One file per kind of save, so each pulls in only its own server action.

import {
  copyPageAction as copyPageOnServer,
  savePageOrderAction as savePageOrderOnServer,
  type SavePageOrderResult,
} from "@/app/actions/page-order-actions";
import type { PageOrderReference } from "@/lib/page-order";
import { applyPageCopy, applyPageOrder } from "./model";
import { isDeviceWalkthrough } from "./registry";
import { updateDeviceWalkthrough } from "./store";

const NOT_KEPT = "This change could not be kept on this device.";

function newId(): string {
  return crypto.randomUUID();
}

export async function savePageOrderAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  order: PageOrderReference[];
}): Promise<SavePageOrderResult> {
  if (!isDeviceWalkthrough(input?.walkthroughId)) return savePageOrderOnServer(input);
  const saved = await updateDeviceWalkthrough(input.walkthroughId, (file) => applyPageOrder(file, input));
  return saved ?? { ok: false, reason: NOT_KEPT };
}

export async function copyPageAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  order: PageOrderReference[];
  copy: { floorId: string; contentPageIndex: number; pageIndex: number };
}): Promise<SavePageOrderResult> {
  if (!isDeviceWalkthrough(input?.walkthroughId)) return copyPageOnServer(input);
  const saved = await updateDeviceWalkthrough(input.walkthroughId, (file) => applyPageCopy(file, input, newId));
  return saved ?? { ok: false, reason: NOT_KEPT };
}
