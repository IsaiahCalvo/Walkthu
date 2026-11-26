import { requireUser } from "@/lib/auth";
import { PRIVATE_DETAILS_API_CACHE } from "@/lib/http-cache";
import {
  createServerTiming,
  jsonWithServerTiming,
} from "@/lib/performance/server-timing";
import {
  getWalkthroughDetails,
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
  await timing.measure("auth", () => requireUser());
  const { id } = await timing.measure("params", () => ctx.params);
  const detailLevel = timing.measureSync("parse", () =>
    new URL(request.url).searchParams.get("level") === "initial"
      ? "initial"
      : "full",
  );
  let details: Awaited<ReturnType<typeof getWalkthroughDetails>>;
  try {
    details = await timing.measure("details", () =>
      getWalkthroughDetails(id, { detailLevel }),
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
    return jsonWithServerTiming(
      { error: "Walkthrough not found" },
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
