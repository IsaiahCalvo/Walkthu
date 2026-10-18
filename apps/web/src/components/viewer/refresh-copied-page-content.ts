"use client";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
export async function refreshCopiedPageContent(
  walkthroughId: string,
): Promise<boolean> {
  try {
    const response = await fetch(
      `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/details?level=full`,
      {
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (!response.ok) return false;
    const { details } = (await response.json()) as {
      details?: WalkthroughDetails;
    };
    if (
      !details ||
      details.id !== walkthroughId ||
      details.detailLevel !== "full" ||
      details.nodeContentAuditComplete !== true
    )
      return false;
    window.__walkthroughPayloadRegistry ??= new Map();
    window.__walkthroughPayloadRegistry.set(walkthroughId, details);
    dispatchWalkthroughEvent("walkthrough.content.refreshed", details);
    return true;
  } catch {
    return false;
  }
}
