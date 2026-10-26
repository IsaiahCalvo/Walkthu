"use server";
import {commitDrawingHistory} from "@/lib/drawing-history-mutation";
import type {HistoryDirection} from "@/lib/drawing-history";

import { requireUser } from "@/lib/auth";
import { parsePageOrder, type PageOrderReference } from "@/lib/page-order";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

export type SavePageOrderResult =
  | { ok: true; order: PageOrderReference[]; revision: number }
  | {
      ok: false;
      conflict: true;
      order: PageOrderReference[];
      revision: number;
      reason: string;
    }
  | { ok: false; reason: string };

export async function savePageOrderAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  order: PageOrderReference[];
},direction:HistoryDirection="commit"): Promise<SavePageOrderResult> {
  const order = parsePageOrder(input?.order);
  if (
    !order ||
    !input.walkthroughId ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0
  ) {
    return { ok: false, reason: "Invalid page order." };
  }
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access)
    return {
      ok: false,
      reason: "You cannot reorder pages in this walkthrough.",
    };
  const { data, error } = await commitDrawingHistory(supabase,"page",{
    p_walkthrough_id: input.walkthroughId,
    p_expected_revision: input.expectedRevision,
    p_order: order,
  },direction);
  if (error)
    return {
      ok: false,
      reason: "Could not save page order. Reload and try again.",
    };
  const savedOrder = parsePageOrder(data?.order);
  if (
    !savedOrder ||
    !Number.isSafeInteger(data?.revision) ||
    data.revision < 0
  ) {
    return {
      ok: false,
      reason:
        "The page order response was invalid. Reload before trying again.",
    };
  }
  if (data.status === "conflict")
    return {
      ok: false,
      conflict: true,
      order: savedOrder,
      revision: data.revision,
      reason:
        "Pages changed in another session. The latest order has been loaded.",
    };
  if (data.status !== "saved")
    return {
      ok: false,
      reason: "Could not confirm page order. Reload before trying again.",
    };
  return { ok: true, order: savedOrder, revision: data.revision };
}
