import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  getWalkthroughsPage,
  parseWalkthroughListSearchParams,
} from "@/lib/walkthroughs";
import { ListReadError } from "@/lib/walkthrough-read-model/errors";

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

  try {
    return NextResponse.json(await getWalkthroughsPage(parsed.options));
  } catch (error) {
    if (!(error instanceof ListReadError)) throw error;
    return NextResponse.json({ error: "Couldn’t load your documents." }, { status: 503 });
  }
}
