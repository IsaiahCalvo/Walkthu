// Walkthru's own part of the desktop worker (make-worker.mjs puts it after
// worker.js): the walks kept on this computer. The page decides what is kept
// (apps/web/src/lib/desktop/kept-walks.ts); this only answers from it, and
// keeps each newer answer of the server on its way through.
/* global within */
const KEPT_WALKS = "walkthru-desktop-walks";
const WALK_ANSWER_MS = 4000;
const SLOW_ANSWER_MS = 30000;
// After a try that got no answer, kept copies answer at once for this long.
const SERVER_REST_MS = 20000;
const FILE_LINK = /^\/(?:storage\/v1\/object\/sign\/|[^/]+\/)?walkthrough-assets\/(.+)$/;
const ANSWERS = [
  /^\/api\/workspace$/,
  /^\/api\/suite\/projects$/,
  /^\/api\/walkthroughs\/home$/,
  /^\/api\/floor-assets\/[^/]+\/preview$/,
  /^\/api\/walkthroughs\/[^/]+\/(first-page-preview|annotations|annotations\/all)$/,
  /^\/api\/walkthroughs\/[^/]+\/recordings\/[^/]+\/transcript-context$/,
  /^\/api\/walkthroughs\/[^/]+\/transcripts\/[^/]+\/text$/,
];
const DETAILS = /^\/api\/walkthroughs\/([^/]+)\/details$/;

let restUntil = 0;
const openFiles = new Map();

const answerKey = (url) => `/__kept/answer${url.pathname}${url.search}`;
const fileKey = (at) => `/__kept/file/${encodeURIComponent(at)}`;
const keptAt = (answer) => Number(answer?.headers.get("x-kept-at") ?? 0);

async function keepAnswer(cache, key, answer) {
  const headers = new Headers({ "x-kept-at": String(Date.now()) });
  const type = answer.headers.get("content-type");
  if (type) headers.set("content-type", type);
  await cache.put(key, new Response(await answer.blob(), { headers }));
}

/** An answer from the server, or an error when it can't be reached. */
async function fromServer(request, haveKept) {
  if (!self.navigator.onLine) throw new Error("offline");
  const resting = Date.now() < restUntil;
  if (haveKept && resting) throw new Error("no answer a moment ago");
  try {
    // With nothing kept, a slow answer is still better than none.
    const answer = await within(fetch(request), haveKept || resting ? WALK_ANSWER_MS : SLOW_ANSWER_MS);
    // A web page is a company's web filter in the server's place: its 403 or
    // 404 must not throw a kept walk away.
    if ((answer.headers.get("content-type") ?? "").includes("text/html")) throw new Error("a web page answered");
    if (answer.status >= 500 && haveKept) throw new Error(String(answer.status));
    restUntil = 0;
    return answer;
  } catch (error) {
    if (error?.name !== "AbortError") restUntil = Date.now() + SERVER_REST_MS;
    throw error;
  }
}

/**
 * The kept answer for one step of opening a walk. Everything in one piece, or
 * its two halves when both are newer: never a half beside an older whole.
 */
async function keptDetails(cache, id, level) {
  const at = (step) => cache.match(answerKey(new URL(`/api/walkthroughs/${id}/details?level=${step}`, self.location.origin)));
  const [full, initial, rest] = await Promise.all(["full", "initial", "rest"].map(at));
  if (level === "full") return full;
  const halves = initial && rest ? Math.min(keptAt(initial), keptAt(rest)) : 0;
  if (halves > keptAt(full)) return level === "initial" ? initial : rest;
  return full ?? (level === "initial" ? initial : rest);
}

/** One page's marks: as they were asked for, or out of the whole walk's. */
async function keptMarks(cache, url) {
  const [own, all] = await Promise.all([cache.match(answerKey(url)), cache.match(`/__kept/answer${url.pathname}/all`)]);
  if (!all || keptAt(own) >= keptAt(all)) return own;
  const page = `${url.searchParams.get("floorId")}:${url.searchParams.get("pageIndex")}`;
  const { annotationsByPage } = await all.json();
  return new Response(JSON.stringify({ annotations: annotationsByPage?.[page] ?? [] }), {
    headers: { "content-type": "application/json", "x-kept-at": String(keptAt(all)) },
  });
}

async function tellPage(event, type, walkthroughId) {
  const page = event.clientId ? await self.clients.get(event.clientId) : null;
  page?.postMessage({ type, walkthroughId });
}

async function answered(event, url) {
  const { request } = event;
  const cache = await caches.open(KEPT_WALKS);
  const walk = DETAILS.exec(url.pathname);
  const key = answerKey(url);
  const kept = await (walk ? keptDetails(cache, walk[1], url.searchParams.get("level") ?? "full")
    : url.pathname.endsWith("/annotations") ? keptMarks(cache, url) : cache.match(key));
  // A walk started here that the server doesn't have yet (new-walks.ts): asked
  // about it, the server would only say there is no such walk.
  const id = /^\/api\/walkthroughs\/([^/]+)\/./.exec(url.pathname)?.[1];
  if (id && await cache.match(`/__kept/new/${id}`)) {
    if (walk) await tellPage(event, "walkthru:kept-shown", id);
    return kept ?? Response.error();
  }
  let answer;
  try {
    answer = await fromServer(request, Boolean(kept));
  } catch (error) {
    if (!kept || error?.name === "AbortError") throw error;
    if (walk) await tellPage(event, "walkthru:kept-shown", walk[1]);
    return kept;
  }
  const type = answer.headers.get("content-type") ?? "";
  if (answer.ok && (type.includes("json") || type.startsWith("image/")) && !url.searchParams.has("q")) {
    const copy = answer.clone();
    // Home asks for a walk's first step when the mouse is over its card. Only
    // a walk that was opened here has the rest of it here too.
    const opened = !walk || await cache.match(`/__kept/walk/${walk[1]}`);
    if (opened) event.waitUntil(keepAnswer(cache, key, copy).catch(() => {}));
  } else if (answer.status === 403 || answer.status === 404) {
    // Gone, or not this account's any more: it goes from this computer too.
    // For a whole walk the page asks once more first.
    if (walk) await tellPage(event, "walkthru:gone", walk[1]);
    else event.waitUntil(cache.delete(key));
  }
  return answer;
}

/** A kept file, or the part of it a player or the plan viewer asked for. */
async function fileAnswer(request, at) {
  let file = openFiles.get(at);
  if (!file) {
    const kept = await (await caches.open(KEPT_WALKS)).match(fileKey(at));
    if (!kept) return fetch(request);
    file = { body: await kept.blob(), type: kept.headers.get("content-type") ?? "application/octet-stream" };
  }
  // Read from disk once, not again for every part of a big plan.
  openFiles.delete(at);
  openFiles.set(at, file);
  if (openFiles.size > 8) openFiles.delete(openFiles.keys().next().value);
  const { size } = file.body;
  const headers = { "content-type": file.type, "accept-ranges": "bytes" };
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!asked || (!asked[1] && !asked[2])) {
    return new Response(file.body, { headers: { ...headers, "content-length": String(size) } });
  }
  const start = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]));
  const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  return new Response(file.body.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${size}` },
  });
}

/** Where a file link points, without its token: the same file next week too. */
function storedFile(url) {
  const at = FILE_LINK.exec(url.pathname)?.[1];
  try {
    return at ? decodeURIComponent(at) : null;
  } catch {
    return null;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.mode === "navigate") return;
  const url = new URL(request.url);
  const at = storedFile(url);
  if (at) event.respondWith(fileAnswer(request, at));
  else if (url.origin === self.location.origin && (DETAILS.test(url.pathname) || ANSWERS.some((rule) => rule.test(url.pathname)))) {
    event.respondWith(answered(event, url));
  }
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "walkthru:forget") openFiles.clear();
  if (event.data?.type === "walkthru:server-back") restUntil = 0;
});
