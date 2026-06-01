import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  loadAiJobsForWalkthrough,
  parseAiJobSearchParams,
} from "@/lib/ai-job-read-model";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

export async function GET(
  request: Request,
  ctx: { params: Params },
): Promise<Response> {
  await requireUser();
  const { id } = await ctx.params;
  const parsed = parseAiJobSearchParams(new URL(request.url).searchParams);

  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const supabase = await createClient();
  const result = await loadAiJobsForWalkthrough({
    supabase,
    walkthroughId: id,
    surface: parsed.surface,
    sourceTable: parsed.sourceTable,
    sourceId: parsed.sourceId,
    limit: parsed.limit,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 500 });
  }

  return NextResponse.json({ jobs: result.jobs });
}
