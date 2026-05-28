import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getWalkthroughDetails } from "@/lib/walkthroughs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string }>;

export async function GET(
  _request: Request,
  ctx: { params: Params },
): Promise<Response> {
  await requireUser();
  const { id } = await ctx.params;
  const details = await getWalkthroughDetails(id);
  if (!details) {
    return NextResponse.json({ error: "Walkthrough not found" }, { status: 404 });
  }
  return NextResponse.json({ details });
}
