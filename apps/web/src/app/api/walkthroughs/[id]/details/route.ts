import { requireUser } from "@/lib/auth";
import { isWrongAccountForWalkthrough } from "@/lib/walkthrough-wrong-account";
import { PRIVATE_DETAILS_API_CACHE } from "@/lib/http-cache";
import {
  createServerTiming,
  jsonWithServerTiming,
} from "@/lib/performance/server-timing";
import {
  getWalkthroughDetails,
  getWalkthroughRest,
  WalkthroughFloorsLoadError,
} from "@/lib/walkthroughs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

export async function GET(
  request: Request,
  ctx: { params: Params },
): Promise<Response> {
  const timing = createServerTiming();
  const user = await timing.measure("auth", () => requireUser());
  const { id } = await timing.measure("params", () => ctx.params);
  const detailLevel = timing.measureSync("parse", () => {
    const level = new URL(request.url).searchParams.get("level");
    return level === "initial" || level === "rest" ? level : "full";
  });
  let details: Awaited<ReturnType<typeof getWalkthroughDetails | typeof getWalkthroughRest>>;
  try {
    details = await timing.measure("details", async () =>
      detailLevel === "rest"
        ? getWalkthroughRest(id)
        : getWalkthroughDetails(id, { detailLevel }),
    );
  } catch (error) {
    if (error instanceof WalkthroughFloorsLoadError) {
      return jsonWithServerTiming(
        { error: "Couldn’t load floor plans. Try again." },
        timing,
        {
          status: 503,
          headers: { "Cache-Control": PRIVATE_DETAILS_API_CACHE },
        },
      );
    }
    throw error;
  }
  if (!details) {
    // Followed an invite email while signed in with another account: say so,
    // as Survey's invite page does, instead of "not found".
    const wrongAccount = await timing.measure("invite", () =>
      isWrongAccountForWalkthrough(id, user?.email ?? null),
    );
    return jsonWithServerTiming(
      wrongAccount
        ? { error: "Walkthrough not found", reason: "wrong_account" }
        : { error: "Walkthrough not found" },
      timing,
      { status: 404 },
    );
  }
  // A saved link to a walk in Archive: say so. It used to open as an empty new
  // walk with Add plan (#1079).
  if (detailLevel === "initial" && "archivedAt" in details && details.archivedAt) {
    return jsonWithServerTiming(
      { error: "Walkthrough is in Archive", reason: "archived" },
      timing,
      { status: 404 },
    );
  }
  return jsonWithServerTiming(
    { details },
    timing,
    { headers: { "Cache-Control": PRIVATE_DETAILS_API_CACHE } },
  );
}
