import { fetchFile } from "@/lib/fetch-file";
import { hasCopiedNodes } from "@/lib/suite/walk-names";
import {
  KEPT_WALKS,
  answerKey,
  fileKey,
  keepJson,
  keptAt,
  namesPath,
  openKept,
  readKeptJson,
  tellWorker,
  walkKey,
} from "./kept-store";

// Every walk opened in the desktop app, and every walk made available offline
// in a browser, is kept whole on the computer: what the server says is in it,
// and its plans, photos, videos and recordings.
// This decides what is kept and fetches it, quietly, after a walk opened;
// desktop/worker-data.js answers from it when the server can't be reached.

/** Kept files take at most this much; the walks opened longest ago go first. */
export const KEPT_LIMIT_BYTES = 2 * 1024 * 1024 * 1024;

type KeptWalk = {
  openedAt: number;
  /** Where each of its files is stored, and its size. */
  files: Record<string, number>;
  /** Not whole yet, or a save reached the server since it was last read. */
  behind?: boolean;
  /** Kept on purpose ("Make available offline"): it never goes to make room. */
  pinned?: boolean;
};
export type KeptIndex = { owner: string; walks: Record<string, KeptWalk> };

type RecordingRow = { id: string; storage_path: string | null };
type TranscriptRow = { id: string; recording_id?: string | null; text?: string | null };
type KeptDetails = { nodes?: { id: string; suiteDeviceId?: string | null }[]; audioRecordings?: RecordingRow[]; transcripts?: TranscriptRow[] } & Record<string, unknown>;
/** What of a walk a save changed: the walk itself, or the marks on its pages. */
export type WalkPart = "details" | "marks";

export type KeptWalksEnv = {
  open: () => Promise<Cache>;
  fetch: typeof fetch;
  now: () => number;
  /** A link to a recording's sound; the details carry none. Rejects when there is no answer. */
  recordingLink: (recordingId: string) => Promise<string | null>;
  /** Is there work of this walk that the server doesn't have yet? */
  hasUnsent: (walkthroughId: string) => Promise<boolean>;
  limitBytes: number;
};

const INDEX = "/__kept/index";
const FILE_LINK = /^\/(?:storage\/v1\/object\/sign\/|[^/]+\/)?walkthrough-assets\/(.+)$/;
const KEPT_HOSTS = /\.(supabase\.co|r2\.cloudflarestorage\.com)$/;
const STORAGE_ORIGIN = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const FILM = /\.(mp4|mov|m4v)$/i;

/** Where a file link points, without its token; null for any other text. */
export function storedFile(link: string, origin: string): string | null {
  if (!link.includes("walkthrough-assets/")) return null;
  try {
    const url = new URL(link, origin);
    const isOurs = url.origin === origin || KEPT_HOSTS.test(url.hostname) || url.origin === STORAGE_ORIGIN;
    if (!isOurs) return null;
    const at = FILE_LINK.exec(url.pathname)?.[1];
    return at ? decodeURIComponent(at) : null;
  } catch {
    return null;
  }
}

/** Every stored file the details link to: where it is stored, and the link. */
export function filesIn(details: unknown, origin: string): Map<string, string> {
  const found = new Map<string, string>();
  const look = (value: unknown) => {
    if (typeof value === "string") {
      const at = storedFile(value, origin);
      if (at && !found.has(at)) found.set(at, value);
    } else if (Array.isArray(value)) value.forEach(look);
    else if (value && typeof value === "object") Object.values(value).forEach(look);
  };
  look(details);
  return found;
}

export function keptBytes(index: KeptIndex): number {
  const files = new Map<string, number>();
  for (const walk of Object.values(index.walks)) for (const [at, size] of Object.entries(walk.files)) files.set(at, size);
  let total = 0;
  for (const size of files.values()) total += size;
  return total;
}

const detailsPath = (id: string, level: string) => `/api/walkthroughs/${id}/details?level=${level}`;
const marksPath = (id: string) => `/api/walkthroughs/${id}/annotations/all`;

export function createKeptWalks(owner: string, given: Partial<KeptWalksEnv> = {}) {
  const env: KeptWalksEnv = {
    open: openKept,
    fetch: (...args) => window.fetch(...args),
    now: Date.now,
    recordingLink: async () => null,
    hasUnsent: async () => false,
    limitBytes: KEPT_LIMIT_BYTES,
    ...given,
  };
  const origin = window.location.origin;
  // One change to the list at a time, or two would each write their own copy.
  let line: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const run = line.then(work, work);
    line = run.catch(() => {});
    return run;
  };

  async function readIndex(cache: Cache): Promise<KeptIndex> {
    const kept = await readKeptJson<KeptIndex>(cache, INDEX);
    return kept?.owner === owner && kept.walks ? kept : { owner, walks: {} };
  }
  const change = (edit: (index: KeptIndex) => void) =>
    inTurn(async () => {
      const cache = await env.open();
      const index = await readIndex(cache);
      edit(index);
      await keepJson(cache, INDEX, index);
      return index;
    });

  const list = () => inTurn(async () => readIndex(await env.open()));

  /** The newest kept details: the walk in one piece, or its second half. */
  async function newest(cache: Cache, id: string) {
    const [full, initial, rest] = await Promise.all(
      ["full", "initial", "rest"].map((level) => cache.match(answerKey(detailsPath(id, level)))),
    );
    const halves = initial && rest ? Math.min(keptAt(initial), keptAt(rest)) : 0;
    const at = Math.max(keptAt(full), halves);
    return { at, parts: halves > keptAt(full) ? [initial!, rest!] : full ? [full] : [] };
  }

  /**
   * Reads one thing from the server and keeps it. False when it didn't come.
   * The worker keeps an answer on its way through too, but not in the app's
   * very first session, when it isn't answering yet.
   */
  async function read(path: string, isRight: (value: unknown) => boolean = () => true, key = path): Promise<boolean> {
    const askedAt = env.now();
    try {
      const answer = await env.fetch(path);
      if (!answer.ok || answer.headers.get("x-kept-at")) return false;
      const text = await answer.text();
      if (!isRight(JSON.parse(text))) return false;
      await (await env.open()).put(
        answerKey(key),
        new Response(text, { headers: { "content-type": "application/json", "x-kept-at": String(askedAt) } }),
      );
      return true;
    } catch {
      return false;
    }
  }
  const readPart = (id: string, part: WalkPart) =>
    part === "marks"
      ? read(marksPath(id))
      : read(detailsPath(id, "full"), (value) => (value as { details?: { id?: string } }).details?.id === id);

  async function dropFiles(cache: Cache, index: KeptIndex, files: Iterable<string>) {
    const used = new Set(Object.values(index.walks).flatMap((walk) => Object.keys(walk.files)));
    for (const at of files) if (!used.has(at)) await cache.delete(fileKey(at));
  }

  async function dropWalk(id: string) {
    let files: string[] = [];
    const index = await change((now) => {
      files = Object.keys(now.walks[id]?.files ?? {});
      delete now.walks[id];
    });
    const cache = await env.open();
    await Promise.all([
      cache.delete(walkKey(id)),
      ...(await cache.keys())
        .filter((kept) => new URL(kept.url).pathname.startsWith(answerKey(`/api/walkthroughs/${id}/`)))
        .map((kept) => cache.delete(kept)),
    ]);
    await dropFiles(cache, index, files);
  }

  /** Room for one more file: walks opened longest ago go, never unsent work
   * and never one kept on purpose. */
  async function makeRoom(id: string, more: number): Promise<boolean> {
    for (;;) {
      const index = await list();
      if (keptBytes(index) + more <= env.limitBytes) return true;
      const oldest = Object.entries(index.walks)
        .filter(([other, walk]) => other !== id && !walk.pinned)
        .sort(([, a], [, b]) => a.openedAt - b.openedAt);
      let dropped = false;
      for (const [other] of oldest) {
        if (await env.hasUnsent(other)) continue;
        await dropWalk(other);
        dropped = true;
        break;
      }
      if (!dropped) return false;
    }
  }

  /** Fetches one whole file. False when the server couldn't be reached. */
  async function keepFile(cache: Cache, id: string, at: string, link: string): Promise<boolean> {
    if (await cache.match(fileKey(at))) {
      const size = Object.values((await list()).walks).find((walk) => at in walk.files)?.files[at];
      if (size !== undefined) {
        await change((index) => void (index.walks[id] && (index.walks[id].files[at] = size)));
        return true;
      }
    }
    let answer: Response;
    try {
      answer = await fetchFile(link, {}, env.fetch);
    } catch {
      return false;
    }
    const type = answer.headers.get("content-type") ?? "application/octet-stream";
    const expected = Number(answer.headers.get("content-length") ?? 0);
    // A link that ran out or a file that is gone: the other files still come.
    if (answer.status !== 200 || type.includes("text/html")) {
      await answer.body?.cancel().catch(() => {});
      return true;
    }
    if (expected > env.limitBytes) return true;
    let body: Blob;
    try {
      body = await answer.blob();
    } catch {
      return false;
    }
    if (expected && body.size !== expected && !answer.headers.get("content-encoding")) return true;
    if (!(await makeRoom(id, body.size))) return true;
    await cache.put(fileKey(at), new Response(body, { headers: { "content-type": type, "content-length": String(body.size) } }));
    await change((index) => void (index.walks[id] && (index.walks[id].files[at] = body.size)));
    return true;
  }

  const running = new Map<string, Promise<boolean>>();

  async function keptDetails(cache: Cache, id: string): Promise<KeptDetails[]> {
    const { parts } = await newest(cache, id);
    return Promise.all(parts.map(async (part) => ((await part.clone().json()) as { details: KeptDetails }).details));
  }

  /** Only the job file made here needs them, so a walk without them is still whole. */
  async function keepNames(cache: Cache, id: string) {
    const copies = (await keptDetails(cache, id)).some((part) => hasCopiedNodes(part.nodes ?? []));
    await read(`${namesPath(id)}${copies ? "?copies=1" : ""}`, () => true, namesPath(id));
  }

  /** Brings a kept walk's files up to its details. False when it had to stop. */
  async function keepFiles(id: string, isStopped: () => boolean): Promise<boolean> {
    const cache = await env.open();
    const details = await keptDetails(cache, id);
    if (details.length === 0) return false;
    const files = filesIn(details, origin);
    const recordings = details
      .flatMap((part) => part.audioRecordings ?? [])
      .filter((row): row is RecordingRow & { storage_path: string } => Boolean(row?.id && row.storage_path));
    const wanted = new Set([...files.keys(), ...recordings.map((row) => row.storage_path)]);
    const have = (await list()).walks[id]?.files ?? {};

    const gone = Object.keys(have).filter((at) => !wanted.has(at));
    if (gone.length > 0) {
      const index = await change((now) => gone.forEach((at) => delete now.walks[id]?.files[at]));
      await dropFiles(cache, index, gone);
    }
    // The plans, photos and sound first; films are big.
    const links = [...files].filter(([at]) => !(at in have));
    const films = links.filter(([at]) => FILM.test(at));
    for (const [at, link] of links.filter(([at]) => !FILM.test(at))) {
      if (isStopped() || !(await keepFile(cache, id, at, link))) return false;
    }
    for (const row of recordings) {
      if (row.storage_path in have) continue;
      if (isStopped()) return false;
      let link: string | null;
      try {
        link = await env.recordingLink(row.id);
      } catch {
        return false;
      }
      if (link && !(await keepFile(cache, id, storedFile(link, origin) ?? row.storage_path, link))) return false;
    }
    // What was said, word for word, is read on its own.
    for (const row of details.flatMap((part) => part.transcripts ?? [])) {
      const paths = [
        ...(row.text == null ? [`/api/walkthroughs/${id}/transcripts/${row.id}/text`] : []),
        ...(row.recording_id ? [`/api/walkthroughs/${id}/recordings/${row.recording_id}/transcript-context`] : []),
      ];
      for (const path of paths) {
        if (isStopped()) return false;
        if (!(await cache.match(answerKey(path)))) await read(path);
      }
    }
    for (const [at, link] of films) {
      if (isStopped() || !(await keepFile(cache, id, at, link))) return false;
    }
    return true;
  }

  return {
    list,

    /** Notes that a walk is open here, so its answers are kept from now on. */
    async opened(id: string) {
      await change((index) => {
        index.walks[id] = { ...(index.walks[id] ?? { files: {}, behind: true }), openedAt: env.now() };
      });
      await keepJson(await env.open(), walkKey(id), {});
    },

    /** A walk made here, with its files in the cache already. It is read once the server has it. */
    async adopt(id: string, files: Record<string, number>) {
      await change((index) => void (index.walks[id] = { openedAt: env.now(), files, behind: true }));
      await keepJson(await env.open(), walkKey(id), {});
    },

    /** Kept on purpose, until it is dropped. */
    async pin(id: string) {
      await change((index) => {
        if (index.walks[id]) index.walks[id].pinned = true;
      });
    },

    /** Marks a walk to be read again, also after the app was closed. */
    async behind(id: string) {
      await change((index) => {
        if (index.walks[id]) index.walks[id].behind = true;
      });
    },

    /** Reads a walk again after a save. False when the server couldn't be reached. */
    async refresh(id: string, parts: readonly WalkPart[]): Promise<boolean> {
      for (const part of parts) if (!(await readPart(id, part))) return false;
      if (parts.includes("details")) await keepNames(await env.open(), id);
      return true;
    },

    /** The kept walk is whole, and as new as the server's. */
    async upToDate(id: string) {
      await change((index) => void delete index.walks[id]?.behind);
    },

    drop: dropWalk,

    /** The name of a kept walk, as it was when it was last read. */
    async nameOf(id: string): Promise<string> {
      const details = await keptDetails(await env.open(), id).catch(() => []);
      return details.map(({ name }) => name).find((name): name is string => typeof name === "string") ?? "";
    },

    /** Asks again whether a walk is really gone: a passing error says so too. */
    async isGone(id: string): Promise<boolean> {
      const answer = await env.fetch(detailsPath(id, "initial")).catch(() => null);
      await answer?.body?.cancel().catch(() => {});
      return answer?.status === 403 || answer?.status === 404;
    },

    /**
     * Makes the kept walk whole: reads it when nothing newer than `since` is
     * here, then its files. One run at a time for a walk. False when some of
     * it is still missing.
     */
    keep(id: string, since: number, isStopped: () => boolean = () => false): Promise<boolean> {
      const current = running.get(id);
      if (current) return current;
      const run = (async () => {
        const cache = await env.open();
        if ((await newest(cache, id)).at < since && !(await readPart(id, "details"))) return false;
        if (keptAt(await cache.match(answerKey(marksPath(id)))) < since && !(await readPart(id, "marks"))) return false;
        if (keptAt(await cache.match(answerKey(namesPath(id)))) < Math.max(since, 1)) await keepNames(cache, id);
        for (let at = 0; ; ) {
          const now = (await newest(cache, id)).at;
          if (now <= at) return true;
          at = now;
          if (!(await keepFiles(id, isStopped))) return false;
        }
      })().finally(() => running.delete(id));
      running.set(id, run);
      return run;
    },

    /** Is this walk here, with what is in it? */
    async has(id: string) {
      return (await newest(await env.open(), id)).parts.length > 0;
    },
  };
}

export type KeptWalks = ReturnType<typeof createKeptWalks>;

/** Signed out, or someone else signed in: nothing of the last account stays. */
export async function forgetKeptWalks() {
  tellWorker("walkthru:forget");
  await window.caches.delete(KEPT_WALKS);
}

/** Empties the kept walks unless they are this account's own. */
export async function keepOnlyWalksOf(owner: string | null) {
  const index = await readKeptJson<KeptIndex>(await openKept(), INDEX);
  if (!owner || (index && index.owner !== owner)) await forgetKeptWalks();
}
