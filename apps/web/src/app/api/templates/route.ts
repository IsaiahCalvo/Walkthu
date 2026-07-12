import { requireUser } from "@/lib/auth";
import { PRIVATE_TEMPLATES_API_CACHE } from "@/lib/http-cache";
import {
  createServerTiming,
  jsonWithServerTiming,
} from "@/lib/performance/server-timing";
import { getTemplates } from "@/lib/walkthroughs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(): Promise<Response> {
  const timing = createServerTiming();
  await timing.measure("auth", () => requireUser());
  const templates = await timing.measure("templates", () => getTemplates());
  return jsonWithServerTiming(
    { templates },
    timing,
    { headers: { "Cache-Control": PRIVATE_TEMPLATES_API_CACHE } },
  );
}
