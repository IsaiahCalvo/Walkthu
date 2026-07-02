// Warm scheduling for walkthrough viewer payloads.
//
// Opening a walkthrough already triggers a full server render of
// /walkthroughs/[id], whose <WalkthroughMount> delivers the details payload to
// TabShell. Warming that same walkthrough via /api/walkthroughs/[id]/details
// at the same time doubles the heaviest server fetch in the app. The planner
// therefore gives any walkthrough with a route delivery in flight (or already
// the current route) a long grace delay — the warm becomes a fallback that the
// registry effect cancels as soon as the route payload registers.
//
// Restored background tabs are staggered instead of fired simultaneously so
// they don't compete with the active tab's own load right at startup.

export const ROUTE_PAYLOAD_GRACE_MS = 4000;
export const BACKGROUND_WARM_STAGGER_MS = 750;

export type WarmPlanEntry = {
  walkthroughId: string;
  delayMs: number;
};

export function walkthroughPathFor(walkthroughId: string) {
  return `/walkthroughs/${walkthroughId}`;
}

export function planWarmSchedule({
  walkthroughIds,
  mountedWalkthroughIds,
  currentPath,
  routePayloadPendingIds,
}: {
  walkthroughIds: string[];
  mountedWalkthroughIds: ReadonlySet<string>;
  currentPath: string;
  routePayloadPendingIds: ReadonlySet<string>;
}): WarmPlanEntry[] {
  const plan: WarmPlanEntry[] = [];
  let backgroundIndex = 0;
  const seen = new Set<string>();

  for (const walkthroughId of walkthroughIds) {
    if (seen.has(walkthroughId)) continue;
    seen.add(walkthroughId);
    if (mountedWalkthroughIds.has(walkthroughId)) continue;

    const routeDeliveryInFlight =
      routePayloadPendingIds.has(walkthroughId) ||
      currentPath === walkthroughPathFor(walkthroughId);

    if (routeDeliveryInFlight) {
      plan.push({ walkthroughId, delayMs: ROUTE_PAYLOAD_GRACE_MS });
      continue;
    }

    plan.push({
      walkthroughId,
      delayMs: backgroundIndex * BACKGROUND_WARM_STAGGER_MS,
    });
    backgroundIndex += 1;
  }

  return plan;
}
