import { resolvePublicShareWalkthrough } from "@/lib/public-share-walkthrough";
import {
  createServerTiming,
  jsonWithServerTiming,
} from "@/lib/performance/server-timing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ token: string }>;

export async function GET(
  _request: Request,
  context: { params: Params },
): Promise<Response> {
  const timing = createServerTiming();
  const { token } = await timing.measure("params", () => context.params);
  const result = await timing.measure("share", () =>
    resolvePublicShareWalkthrough(token),
  );
  if (!result) {
    return jsonWithServerTiming(
      { error: "Shared walkthrough not found" },
      timing,
      {
        status: 404,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
  return jsonWithServerTiming(result, timing, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
