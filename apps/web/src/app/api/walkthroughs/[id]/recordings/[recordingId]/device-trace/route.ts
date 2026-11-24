import { cleanDeviceTrace } from "@/lib/device-recordings";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

// The phone app's half of "record one walk on several devices" (Nightly flag
// multi-device-recording): after a recording uploads, the app sends which
// device made it and its voice loudness trace. Kept apart from finalize-upload
// so an older database (no device columns) or a refused trace never holds up
// the audio itself. Only the recording's owner can set it.

const MAX_BODY_BYTES = 96 * 1024;

type RouteContext = { params: Promise<{ id: string; recordingId: string }> };

function respond(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().slice(0, max);
  return text.length > 0 ? text : null;
}

export async function POST(request: Request, context: RouteContext) {
  const token = /^Bearer ([^\s]{1,4096})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return respond(401, { ok: false, code: "unauthorized" });

  const { id: walkthroughId, recordingId } = await context.params;
  if (!isUuid(walkthroughId) || !isUuid(recordingId)) {
    return respond(400, { ok: false, code: "invalid_request" });
  }
  const text = await request.text().catch(() => "");
  if (text.length === 0 || text.length > MAX_BODY_BYTES) {
    return respond(400, { ok: false, code: "invalid_request" });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return respond(400, { ok: false, code: "invalid_request" });
  }
  const trace = cleanDeviceTrace({ pauseSpans: body.pauseSpans, levelProfile: body.levelProfile });
  if (!trace) return respond(400, { ok: false, code: "invalid_trace" });

  const admin = createSupabaseAdminClient();
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return respond(401, { ok: false, code: "unauthorized" });

  const { data, error } = await admin
    .from("audio_recordings")
    .update({
      device_id: cleanText(body.deviceId, 128),
      device_label: cleanText(body.deviceLabel, 80),
      pause_spans: trace.pauseSpans,
      level_profile: trace.levelProfile,
    })
    .eq("id", recordingId)
    .eq("walkthrough_id", walkthroughId)
    .eq("owner_id", auth.user.id)
    .is("deleted_at", null)
    .select("id");
  if (error) {
    // 42703: the database doesn't have the device columns yet. The app keeps
    // the trace and sends it again later.
    return respond(error.code === "42703" ? 503 : 500, { ok: false, code: "not_saved" });
  }
  if (!data || data.length === 0) return respond(404, { ok: false, code: "not_found" });
  return respond(200, { ok: true });
}
