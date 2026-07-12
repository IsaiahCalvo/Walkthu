import { requireUser } from "@/lib/auth";
import { PRIVATE_DETAILS_API_CACHE } from "@/lib/http-cache";
import {
  createServerTiming,
  jsonWithServerTiming,
} from "@/lib/performance/server-timing";
import { getWalkthroughDetails } from "@/lib/walkthroughs";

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
  const level = timing.measureSync("parse", () =>
    new URL(request.url).searchParams.get("level") === "initial"
      ? "initial"
      : "full",
  );
  const details = await timing.measure("details", () =>
    getWalkthroughDetails(id, { detailLevel: level }),
  );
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
