import { showToast } from "@/vendor/survey-viewer/src/utils/toast";

/** The address that opens the walkthrough on this comment, as the mention email's. */
export const commentLink = (walkthroughId: string, commentId: string) =>
  `${window.location.origin}/walkthroughs/${walkthroughId}?comment=${commentId}`;

export async function copyCommentLink(walkthroughId: string, commentId: string) {
  try {
    await navigator.clipboard.writeText(commentLink(walkthroughId, commentId));
    showToast("Link copied", "success");
  } catch {
    showToast("Could not copy the link");
  }
}
