/** Survey's page glide (utils/pageScrollGlide.js PAGE_GLIDE_MS): 250ms, easing out. */
export const PAGE_GLIDE_MS = 250;

/**
 * Which way a page move glides: 1 when the new page is later (it comes up
 * from below, as Survey's pages scroll Down), -1 when it is earlier, 0 when
 * there is no move to show. However far the jump, the glide is one screen:
 * Survey jumps to one screen short of a far page and glides the last screen.
 */
export function pageGlideDirection(from: number, to: number): 1 | -1 | 0 {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return 0;
  return to > from ? 1 : -1;
}

