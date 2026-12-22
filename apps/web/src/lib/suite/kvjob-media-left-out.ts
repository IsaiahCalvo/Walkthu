/**
 * Send to Plot (#607): the job file route names the photos, videos and
 * recordings it left out in this header, "all" or a count, so the menu can say so on screen. The
 * file's own `notes` say it too, but nobody sees those until Plot opens it.
 */
export const KVJOB_MEDIA_LEFT_OUT_HEADER = "X-Kvjob-Media-Left-Out";

/** The on-screen warning for the header's value, or null when nothing was left out. */
export function mediaLeftOutWarning(value: string | null): string | null {
  if (!value) return null;
  if (value === "all") {
    return "Saved, but the walk's photos, videos and recordings could not be read, so none are in the job file. They stay in Walkthru.";
  }
  const count = Number.parseInt(value, 10);
  if (!Number.isFinite(count) || count <= 0) return null;
  return count === 1
    ? "Saved, but 1 photo, video or recording is left out of the job file. It stays in Walkthru."
    : `Saved, but ${count} photos, videos or recordings are left out of the job file. They stay in Walkthru.`;
}
