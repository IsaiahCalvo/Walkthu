"use server";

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
}): Promise<SavePageOrderResult> {
  const order = parsePageOrder(input?.order);
  if (
    !order ||
    (order.length > 0 && order.every((page) => page.hidden)) ||
    typeof input.walkthroughId !== "string" ||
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
  if (!access) {
    return { ok: false, reason: "You cannot change pages in this walkthrough." };
  }
  const { data, error } = await supabase.rpc("save_walkthrough_page_order", {
    p_walkthrough_id: input.walkthroughId,
    p_expected_revision: input.expectedRevision,
    p_order: order,
  });
  if (error) {
    return {
      ok: false,
      reason:
        error.message === "The page source has changed. Reload before reordering."
          ? error.message
          : "Could not save the page order. Try again.",
    };
  }
  const result = data as { status?: unknown; revision?: unknown; order?: unknown } | null;
  const savedOrder = parsePageOrder(result?.order);
  const revision = result?.revision;
  if (!savedOrder || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) {
    return { ok: false, reason: "Could not confirm the page order. Reload and try again." };
  }
  if (result?.status === "conflict") {
    return {
      ok: false,
      conflict: true,
      order: savedOrder,
      revision,
      reason: "Pages changed in another window. The latest order is now showing.",
    };
  }
  if (result?.status !== "saved") {
    return { ok: false, reason: "Could not confirm the page order. Reload and try again." };
  }
  return { ok: true, order: savedOrder, revision };
}
