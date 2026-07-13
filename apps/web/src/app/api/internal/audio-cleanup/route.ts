import {
  cleanupExpiredAudioUploadReservations,
} from "@/lib/supabase-audio-upload-finalization";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { purgeDeletedWalkthroughs } from "@/lib/walkthrough-deletion-cleanup";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    request.headers.get("authorization") !== `Bearer ${secret}`
  ) {
    return Response.json({ ok: false }, { status: 401 });
  }

  try {
    const admin = createSupabaseAdminClient();
    // Expire upload capabilities first. A walkthrough purge then sees the
    // terminal reservation state and cannot race a still-leased finalizer.
    const reservations = await cleanupExpiredAudioUploadReservations(admin, 100);
    const walkthroughs = await purgeDeletedWalkthroughs(admin, 10);
    const ok = reservations.failed === 0 && walkthroughs.failed === 0;
    return Response.json(
      { ok, reservations, walkthroughs },
      { status: ok ? 200 : 503 },
    );
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
