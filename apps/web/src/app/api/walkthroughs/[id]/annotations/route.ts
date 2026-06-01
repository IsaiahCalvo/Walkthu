import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  loadAnnotationsForPage,
  parseAnnotationPageSearchParams,
} from "@/lib/walkthrough-read-model/details-annotations";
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
  const parsed = parseAnnotationPageSearchParams(
    new URL(request.url).searchParams,
  );

  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const supabase = await createClient();
  const annotations = await loadAnnotationsForPage({
    supabase,
    walkthroughId: id,
    floorId: parsed.floorId,
    pageIndex: parsed.pageIndex,
  });

  return NextResponse.json({ annotations });
}
