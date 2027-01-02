"use server";

import { getCurrentUser } from "@/lib/auth";
import { sendCommentMentionEmail } from "@/lib/email-server";
import { createClient } from "@/utils/supabase/server";
import { publicAppUrl } from "@/lib/public-app-url";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Emails the people a new comment @mentions, with a link to it (Comments on
 * marks, as in Survey). The database hands the author those emails once per
 * comment, so a second call sends nothing.
 */
export async function notifyCommentMentionsAction(input: {
  walkthroughId: string;
  commentId: string;
}): Promise<{ sent: number }> {
  if (!UUID.test(input?.walkthroughId ?? "") || !UUID.test(input?.commentId ?? "")) return { sent: 0 };
  const user = await getCurrentUser();
  if (!user) return { sent: 0 };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_annotation_comment_mentions", {
    p_comment_id: input.commentId,
  });
  if (error || !Array.isArray(data)) return { sent: 0 };
  const appUrl = publicAppUrl() || "http://localhost:3000";
  const link = `${appUrl}/walkthroughs/${input.walkthroughId}?comment=${input.commentId}`;
  let sent = 0;
  for (const row of data as Array<Record<string, unknown>>) {
    if (typeof row.email !== "string") continue;
    const result = await sendCommentMentionEmail({
      to: row.email,
      authorName: typeof row.author_name === "string" ? row.author_name : "Someone",
      walkthroughName: typeof row.walkthrough_name === "string" ? row.walkthrough_name : "a walkthrough",
      body: typeof row.body === "string" ? row.body : "",
      link,
      settingsLink: `${appUrl}/?section=settings&tab=notifications`,
    }).catch(() => null);
    if (result?.sent) sent += 1;
  }
  return { sent };
}
