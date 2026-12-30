/**
 * A photo, video or recording that came with a job file keeps the id it had
 * there in its row's `client_id`. When the walk goes back to that app, the file
 * goes under the same id, so it isn't added to the device a second time (KAL-1055).
 */
const MARK = "job:";
const MEDIA_ID = /^[A-Za-z0-9-]{1,200}$/;

export function broughtClientId(mediaId: string | null | undefined): string | null {
  return mediaId && MEDIA_ID.test(mediaId) ? `${MARK}${mediaId}` : null;
}

export function broughtMediaId(clientId: string | null | undefined): string | null {
  const mediaId = clientId?.startsWith(MARK) ? clientId.slice(MARK.length) : "";
  return MEDIA_ID.test(mediaId) ? mediaId : null;
}

/**
 * The page of another app's job a plan was made from, kept in the floor's
 * `client_id`. The walk names it when it goes back, so that app puts the walk on
 * its own page and doesn't take its printed page in as a new drawing (KAL-1055).
 * `part` is "plan" when only the plan on the page was brought, not the whole
 * printed page: spots are then measured on that plan.
 */
export type CameFrom = { readonly app: "plot" | "survey" | "walkthru"; readonly jobId: string; readonly nativeId: string; readonly part?: "plan" };
const PAGE_MARK = "job-page:";

export function pageCameFrom(from: { app?: unknown; jobId?: unknown; nativeId?: unknown; part?: unknown }): CameFrom | undefined {
  const { app, jobId, nativeId, part } = from;
  const short = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200;
  if ((app !== "plot" && app !== "survey" && app !== "walkthru") || !short(jobId) || !short(nativeId)) return undefined;
  return { app, jobId, nativeId, ...(part === "plan" ? { part } : {}) };
}

export function broughtPageClientId(from: CameFrom | undefined): string | null {
  return from ? PAGE_MARK + JSON.stringify([from.app, from.jobId, from.nativeId, ...(from.part ? [from.part] : [])]) : null;
}

export function broughtPage(clientId: string | null | undefined): CameFrom | undefined {
  if (!clientId?.startsWith(PAGE_MARK)) return undefined;
  try {
    const [app, jobId, nativeId, part] = JSON.parse(clientId.slice(PAGE_MARK.length)) as unknown[];
    return pageCameFrom({ app, jobId, nativeId, part });
  } catch {
    return undefined;
  }
}

/**
 * The id a mark from a job file gets in the walk made of it: a UUID (version 8)
 * from SHA-256 of these words. Survey's `stableId` (jobMarkupImport.js) makes the
 * same one from its own mark, so change both or neither.
 */
export async function broughtMarkId(walkthroughId: string, markId: string): Promise<string> {
  const words = new TextEncoder().encode(["kalvoe-mark", walkthroughId, markId].join("\u001f"));
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", words)).slice(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
