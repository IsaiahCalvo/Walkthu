// The phone plan page's stand-in for @/app/actions/annotation-comment-actions
// (KAL-953 step 2): mark comments open in native's own sheet.
import type * as Server from "@/app/actions/annotation-comment-actions";

export type * from "@/app/actions/annotation-comment-actions";

export const notifyCommentMentionsAction: typeof Server.notifyCommentMentionsAction = async () => ({ sent: 0 });
