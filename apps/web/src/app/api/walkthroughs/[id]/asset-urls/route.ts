import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  parseAssetUrlRefreshBody,
  refreshWalkthroughAssetUrls,
} from "@/lib/walkthrough-read-model/asset-url-refresh";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

export async function POST(
  request: Request,
  ctx: { params: Params },
): Promise<Response> {
  const user = await requireUser();
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 },
    );
  }

  const parsed = parseAssetUrlRefreshBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const supabase = await createClient();
  const result = await refreshWalkthroughAssetUrls({
    supabase,
    walkthroughId: id,
    ownerId: user.id,
    storagePaths: parsed.storagePaths,
  });

  return NextResponse.json(result);
}
