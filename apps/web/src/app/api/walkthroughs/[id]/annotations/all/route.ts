import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { loadAnnotationsByPage } from "@/lib/walkthrough-read-model/details-annotations";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

/** Every sheet's annotations at once, for the viewer's Markups list. */
export async function GET(
  _request: Request,
  ctx: { params: Params },
): Promise<Response> {
  await requireUser();
  const { id } = await ctx.params;
  const supabase = await createClient();
  const annotationsByPage = await loadAnnotationsByPage({
    supabase,
    walkthroughId: id,
  });
  return NextResponse.json({ annotationsByPage });
}
