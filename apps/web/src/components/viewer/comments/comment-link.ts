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

/** Takes the comment out of the address once it was shown, so it doesn't pull the person back when the panel is made again. */
export function forgetCommentLink() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("comment")) return;
  url.searchParams.delete("comment");
  window.history.replaceState(window.history.state, "", url);
}
