import type { MediaRecord } from "@/lib/walkthroughs";

// An open walk gets a new link for every photo about every 5 minutes. A new
// link is a new file to the browser: it fetched each photo on show, and the
// ones either side, in full again, and a playing video started over (#813).
// So the first link a photo or video is shown with stays in use while it
// works. dropSteadyMediaLink() is for the moment it stops (a link lasts 15
// minutes): the next one is then the newest.

const linkByMedia = new Map<string, string>();

type LinkedMedia = Pick<MediaRecord, "id" | "storage_path" | "signedUrl">;
const keyOf = (media: LinkedMedia) => `${media.id} ${media.storage_path}`;

export function steadyMediaLink(media: LinkedMedia): string | null {
  // No link at all: the file is gone, or not this person's to open.
  if (!media.signedUrl) return null;
  const kept = linkByMedia.get(keyOf(media));
  if (kept) return kept;
  linkByMedia.set(keyOf(media), media.signedUrl);
  return media.signedUrl;
}

/** The kept link failed. True when there is a newer one to try. */
export function dropSteadyMediaLink(media: LinkedMedia): boolean {
  const kept = linkByMedia.get(keyOf(media));
  linkByMedia.delete(keyOf(media));
  return Boolean(media.signedUrl) && kept !== undefined && kept !== media.signedUrl;
}
