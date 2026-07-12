import { requireUser } from "@/lib/auth";
import { PRIVATE_HOME_API_CACHE } from "@/lib/http-cache";
import {
  createServerTiming,
  jsonWithServerTiming,
} from "@/lib/performance/server-timing";
import {
  getTemplateCount,
  getWalkthroughsPage,
  parseWalkthroughListSearchParams,
} from "@/lib/walkthroughs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request): Promise<Response> {
  const timing = createServerTiming();
  await timing.measure("auth", () => requireUser());
  const searchParams = new URL(request.url).searchParams;
  const parsed = timing.measureSync("parse", () =>
    parseWalkthroughListSearchParams(searchParams),
  );

  if (!parsed.ok) {
    return jsonWithServerTiming(
      { error: parsed.error },
      timing,
      { status: parsed.status },
    );
  }

  const bootstrap = searchParams.get("bootstrap") === "1";
  const walkthroughsPromise = timing.measure("walkthroughs", () =>
    getWalkthroughsPage(parsed.options),
  );
  const templateCountPromise = bootstrap
    ? timing.measure("templates", () => getTemplateCount())
    : null;
  const page = await walkthroughsPromise;
  const templateCount = templateCountPromise
    ? await templateCountPromise
    : undefined;
  return jsonWithServerTiming(
    bootstrap ? { ...page, templateCount } : page,
    timing,
    { headers: { "Cache-Control": PRIVATE_HOME_API_CACHE } },
  );
}
