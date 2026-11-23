import { getCurrentUser } from "@/lib/auth";
import { endWalkthroughRecording } from "@/lib/end-walkthrough-recording";
import { isSameOriginRequest } from "@/lib/same-origin-request";
import { createClient } from "@/utils/supabase/server";

// KAL-820: the last "stopped" note a tab sends as it closes, through
// navigator.sendBeacon. A beacon carries the sign-in cookie but can't wait
// for an answer, so this only ends the row; the audio was kept on the
// device and uploads the next time the walkthrough opens.

type EndRouteContext = {
  params: Promise<{ id: string; recordingId: string }>;
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, context: EndRouteContext) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ ok: false }, { status: 403 });
  }
  const { id: walkthroughId, recordingId } = await context.params;
  if (!UUID.test(walkthroughId) || !UUID.test(recordingId)) {
    return Response.json({ ok: false }, { status: 400 });
  }
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });

  const supabase = await createClient();
  const result = await endWalkthroughRecording({
    supabase,
    userId: user.id,
    walkthroughId,
    input: { recordingId },
  });
  return Response.json(result, { status: result.ok ? 200 : 404 });
}
