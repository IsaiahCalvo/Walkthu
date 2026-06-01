import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { loadTranscriptTextForWalkthrough } from "@/lib/walkthrough-read-model/details-transcripts";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ id: string; transcriptId: string }>;

export async function GET(
  _request: Request,
  ctx: { params: Params },
): Promise<Response> {
  await requireUser();
  const { id, transcriptId } = await ctx.params;
  const supabase = await createClient();
  const transcript = await loadTranscriptTextForWalkthrough({
    supabase,
    walkthroughId: id,
    transcriptId,
  });

  if (!transcript) {
    return NextResponse.json(
      { error: "Transcript text not found" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    transcriptId: transcript.id,
    text: transcript.text,
  });
}
