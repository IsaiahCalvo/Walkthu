import {
  crashSummaryEmail,
  sendOwnerEmail,
  summarizeCrashes,
  type ClientErrorRow,
} from "@/lib/crash-summary";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const maxDuration = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 30;

// Daily (vercel.json cron): email the owner one summary of the last 24 hours'
// crashes from browsers, phones and the server, and none on a quiet day. Then
// delete reports older than 30 days.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const { data, error } = await admin
    .from("client_errors")
    .select("kind, message, platform, route, repeats, received_at")
    .gte("received_at", since)
    .order("received_at", { ascending: false })
    .limit(5000);
  if (error) {
    return Response.json({ ok: false, step: "read" }, { status: 500 });
  }

  const summary = summarizeCrashes((data ?? []) as ClientErrorRow[]);
  let email: { sent: boolean; reason?: string } = { sent: false, reason: "no crashes" };
  if (summary.total > 0) {
    const day = new Date().toISOString().slice(0, 10);
    email = await sendOwnerEmail(crashSummaryEmail(summary, day));
  }

  const cutoff = new Date(Date.now() - KEEP_DAYS * DAY_MS).toISOString();
  const { error: pruneError } = await admin
    .from("client_errors")
    .delete()
    .lt("received_at", cutoff);

  return Response.json({
    ok: !pruneError,
    total: summary.total,
    groups: summary.groups.length,
    emailed: email.sent,
    reason: email.reason ?? null,
  });
}
