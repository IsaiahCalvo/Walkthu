// The worker that keeps the whole site on this computer, for the desktop app
// only (preload.cjs starts it; no browser does). make-worker.mjs puts the build
// and its file list in front of this text and writes it as desktop-sw.js.
/* global BUILD, FILES */
const KEPT = "kalvoe-desktop-files:";
const CACHE = KEPT + BUILD;
const ANSWER_MS = 3000;
// A Wi-Fi with no internet never answers: wait for it once a start, not once a file.
const QUIET_MS = 30_000;
let quietUntil = 0;

/** The file as an earlier build kept it. A name with a hash never changes. */
async function fromEarlier(path) {
  return path.startsWith("/assets/") ? caches.match(path) : undefined;
}

async function keepAll() {
  const cache = await caches.open(CACHE);
  const waiting = [...FILES];
  const next = async () => {
    for (let path = waiting.pop(); path; path = waiting.pop()) {
      if (await cache.match(path)) continue;
      const answer = (await fromEarlier(path)) ?? await fetch(path, { cache: "no-cache" });
      // A site that is mid-release can answer a file's name with its page.
      const page = (answer.headers.get("content-type") ?? "").includes("text/html");
      if (!answer.ok || (page && path !== "/" && !path.endsWith(".html"))) throw new Error(`${path}: ${answer.status}`);
      // A followed redirect can't answer a page load later: keep a plain copy.
      await cache.put(path, answer.redirected ? new Response(answer.body, { headers: answer.headers }) : answer);
    }
  };
  await Promise.all(Array.from({ length: 6 }, next));
}

self.addEventListener("install", (event) => {
  event.waitUntil(keepAll());
});

// A new build waits until the app is closed, so an open window keeps every
// file of the build it started with. Then the older builds' files go.
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(KEPT) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

const within = (promise, ms) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error("no answer")), ms)),
]);

// The newest page when the site answers, else the kept one. The files it asks
// for next then come from the same build.
async function page(request) {
  try {
    if (!self.navigator.onLine) throw new Error("offline");
    const answer = await within(fetch(request), ANSWER_MS);
    if (answer.status < 500) {
      quietUntil = 0;
      return answer;
    }
    throw new Error(String(answer.status));
  } catch (error) {
    quietUntil = Date.now() + QUIET_MS;
    const kept = await (await caches.open(CACHE)).match("/");
    if (kept) return kept;
    throw error;
  }
}

async function file(request, path) {
  if (path.startsWith("/assets/")) return (await caches.match(path)) ?? fetch(request);
  try {
    if (!self.navigator.onLine || Date.now() < quietUntil) throw new Error("offline");
    return await within(fetch(request), ANSWER_MS);
  } catch (error) {
    const kept = await caches.match(path);
    if (kept) return kept;
    throw error;
  }
}

const KNOWN = new Set(FILES);
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;
  if (request.mode === "navigate") event.respondWith(page(request));
  else if (url.pathname.startsWith("/assets/") || KNOWN.has(url.pathname)) event.respondWith(file(request, url.pathname));
});
