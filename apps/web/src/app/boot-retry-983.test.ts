// KAL-983: right after a release the site can serve index.html before all its
// files. Until the app has drawn, a missing file loads the page again for two
// minutes, then Walkthru says so. Same rules as Survey's bootRetryAfterRelease.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../../public/boot-retry.js", import.meta.url), "utf8");
const START = 1_000_000_000;

type Note = { kids: { textContent?: string }[] };

function open({ store = new Map<string, string>(), now = START, drawn = false, frame = false, onLine = true, readyState = "interactive" } = {}) {
  const listeners: Record<string, ((event?: unknown) => void)[]> = {};
  const timers: { fn: () => void; ms: number }[] = [];
  const notes: Note[] = [];
  // `frame`: the page's stand-in frame shows and the workspace has not drawn yet.
  // `there`: how the site answers when it is asked for the missing file.
  const page = { reloads: 0, drawn, frame, there: false, asked: [] as string[] };
  const element = () => ({
    style: {}, kids: [] as unknown[], setAttribute() {}, addEventListener() {},
    append(...kids: unknown[]) { this.kids.push(...kids); },
    remove() { notes.splice(notes.indexOf(this as Note), 1); },
  });
  const document = {
    readyState,
    documentElement: {
      getAttribute: (name: string) => (name === "data-boot-frame" ? "shell" : "dark"),
      hasAttribute: (name: string) => name === "data-frame-ready" && !page.frame,
    },
    getElementById: () => ({ get childElementCount() { return page.drawn ? 1 : 0; } }),
    body: { append: (note: Note) => notes.push(note) },
    createElement: element,
  };
  const window = {
    location: { origin: "https://walk.test", reload: () => { page.reloads += 1; } },
    navigator: { onLine },
    fetch: async (file: string) => {
      page.asked.push(file);
      return { ok: page.there, headers: new Headers({ "content-type": page.there ? "text/javascript" : "text/html" }) };
    },
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    addEventListener: (type: string, fn: (event?: unknown) => void) => { (listeners[type] ??= []).push(fn); },
  };
  runInNewContext(script, { window, document, setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }), Date: { now: () => now } });
  const fire = (type: string, event?: unknown) => (listeners[type] ?? []).forEach((fn) => fn(event));
  return {
    page, timers, notes, fire,
    miss: (src = "https://walk.test/assets/app-AB12.js") => fire("error", { target: { tagName: "SCRIPT", src } }),
    missSheet: () => fire("error", { target: { tagName: "LINK", rel: "stylesheet", href: "https://walk.test/assets/app-AB12.css" } }),
    tick: async () => {
      timers.splice(0).forEach((timer) => timer.fn());
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

describe("a release that is still arriving (KAL-983)", () => {
  it("listens before any of the app's files are asked for", () => {
    const tag = html.indexOf('<script src="/boot-retry.js"></script>');
    expect(tag).toBeGreaterThan(-1);
    expect(tag).toBeLessThan(html.indexOf("<link"));
    expect(tag).toBeLessThan(html.indexOf("/boot-frame.js"));
  });

  it("asks for the missing file every two seconds and loads the page as soon as it is there", async () => {
    const store = new Map<string, string>();
    const first = open({ store });
    first.miss();
    first.miss();
    expect(first.timers.map((timer) => timer.ms)).toEqual([6000, 1500]);
    await first.tick();
    expect(first.page.asked).toEqual(["https://walk.test/assets/app-AB12.js"]);
    expect(first.page.reloads).toBe(0);
    expect(first.timers.map((timer) => timer.ms)).toEqual([2000]);
    first.page.there = true;
    await first.tick();
    expect(first.page.reloads).toBe(1);
    const second = open({ store, now: START + 2_000 });
    second.fire("unhandledrejection", { reason: new Error("Failed to fetch dynamically imported module: https://walk.test/assets/app-AB12.js") });
    expect(second.timers.map((timer) => timer.ms)).toEqual([4000, 2500]);
  });

  it("loads the page again after ten seconds when the file still isn't there", async () => {
    const page = open();
    page.miss();
    for (let i = 0; i < 5; i += 1) await page.tick();
    expect(page.page.reloads).toBe(1);
  });

  it("loads the page again when the workspace's own files are missing (KAL-1054)", async () => {
    const half = open({ drawn: true, frame: true });
    half.fire("vite:preloadError", { payload: new Error("Failed to fetch dynamically imported module: https://walk.test/assets/tab-shell-AB12.js") });
    half.page.there = true;
    await half.tick();
    expect(half.page.asked).toEqual(["https://walk.test/assets/tab-shell-AB12.js"]);
    expect(half.page.reloads).toBe(1);
    // Safari doesn't name the file.
    const safari = open({ drawn: true, frame: true });
    safari.fire("vite:preloadError", { payload: new Error("Importing a module script failed.") });
    await safari.tick();
    expect(safari.page.reloads).toBe(1);
  });

  it("says it is still trying, and takes the words away if the app draws after all", async () => {
    const slow = open();
    slow.miss();
    expect(slow.notes).toHaveLength(0);
    await slow.tick();
    expect(slow.notes.map((note) => note.kids.map((kid) => kid.textContent))).toEqual([
      ["Walkthru is taking a while to load. Still trying.", "Reload"],
    ]);
    slow.page.drawn = true;
    slow.page.there = true;
    await slow.tick();
    expect(slow.notes).toHaveLength(0);
    expect(slow.page.reloads).toBe(0);
  });

  it("stops after two minutes and says so", () => {
    const late = open({ store: new Map([["walkthru:boot-first-miss", String(START)]]), now: START + 121_000 });
    late.miss();
    expect(late.timers).toHaveLength(0);
    expect(late.notes[0].kids[0].textContent).toBe("Walkthru didn't load. Reload the page to try again.");
  });

  it("never reloads over a drawn app, or for another site's file", async () => {
    const drawn = open({ drawn: true });
    drawn.miss();
    expect(drawn.timers).toHaveLength(0);
    const drawnLater = open();
    drawnLater.miss();
    drawnLater.page.drawn = true;
    drawnLater.page.there = true;
    await drawnLater.tick();
    expect(drawnLater.page.reloads).toBe(0);
    const other = open();
    other.miss("https://fonts.example/x.js");
    other.fire("unhandledrejection", { reason: new Error("something else") });
    expect(other.timers).toHaveLength(0);
  });

  it("reloads when the page's own stylesheet is missing, but not for one a later step brings in", async () => {
    const bare = open({ drawn: true });
    bare.missSheet();
    bare.page.there = true;
    await bare.tick();
    expect(bare.page.reloads).toBe(1);
    const later = open({ drawn: true, readyState: "complete" });
    later.missSheet();
    expect(later.timers).toHaveLength(0);
  });

  it("waits for the connection when offline", () => {
    const off = open({ onLine: false });
    off.miss();
    expect(off.timers).toHaveLength(0);
    expect(off.notes[0].kids.map((kid) => kid.textContent)).toEqual(["You're offline. Walkthru opens when your internet is back."]);
    expect(off.page.reloads).toBe(0);
    off.fire("online");
    expect(off.page.reloads).toBe(1);
  });
});
