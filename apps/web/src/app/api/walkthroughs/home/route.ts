import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  getWalkthroughsPage,
  parseWalkthroughListSearchParams,
} from "@/lib/walkthroughs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request): Promise<Response> {
  await requireUser();
  const parsed = parseWalkthroughListSearchParams(
    new URL(request.url).searchParams,
  );

  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const page = await getWalkthroughsPage(parsed.options);
  return NextResponse.json(page);
}
