import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { loadWalkNames } from "@/lib/suite/walk-names-load";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

/** What other apps know a walk's things by, for the walk kept on a device (walk-names.ts). */
export async function GET(request: Request, ctx: { params: Params }): Promise<Response> {
  await requireUser();
  const { id } = await ctx.params;
  const copies = new URL(request.url).searchParams.has("copies");
  const names = await loadWalkNames(await createClient(), id, copies);
  return names ? NextResponse.json({ names }) : NextResponse.json({ error: "Walkthrough not found" }, { status: 404 });
}
