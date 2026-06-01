import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { loadTranscriptRecordingContext } from "@/lib/walkthrough-read-model/details-transcripts";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string; recordingId: string }>;

export async function GET(
  _request: Request,
  ctx: { params: Params },
): Promise<Response> {
  const user = await requireUser();
  const { id, recordingId } = await ctx.params;
  const supabase = await createClient();
  const context = await loadTranscriptRecordingContext({
    supabase,
    walkthroughId: id,
    recordingId,
    ownerId: user.id,
  });

  return NextResponse.json(context);
}
