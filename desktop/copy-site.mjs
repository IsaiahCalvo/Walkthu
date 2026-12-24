#!/usr/bin/env node
// Puts a copy of the live site into site/, for the installer:
//   node desktop/copy-site.mjs [address]
// The list of files is the one in the site's own desktop-sw.js, so the copy is
// one whole build. A missing file, or the page in place of one, stops it, and
// it starts over a little later: a release takes a minute to reach every file.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import config from "./app.config.cjs";

export async function copySite(origin, dir, get = fetch) {
  const read = async (name) => {
    const answer = await get(`${origin}${name}`, { cache: "no-store" });
    const page = (answer.headers.get("content-type") ?? "").includes("text/html");
    if (!answer.ok || (page && name !== "/" && !name.endsWith(".html"))) throw new Error(`${origin}${name} answered ${answer.status}${page ? " with a page" : ""}`);
    return Buffer.from(await answer.arrayBuffer());
  };
  const worker = await read("/desktop-sw.js");
  const files = JSON.parse(/^const FILES = (\[.*\]);$/m.exec(worker.toString("utf8"))[1]);
  rmSync(dir, { recursive: true, force: true });
  const write = (name, bytes) => {
    const file = path.join(dir, name === "/" ? "index.html" : name);
    if (!file.startsWith(dir + path.sep)) throw new Error(`${name} is outside the copy`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  };
  const waiting = [...files];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let name = waiting.pop(); name; name = waiting.pop()) write(name, await read(name));
  }));
  // A release in the middle of the copy would leave files of two builds.
  if (!worker.equals(await read("/desktop-sw.js"))) throw new Error("the site changed while it was copied: run this again");
  write("/desktop-sw.js", worker);
  return files.length;
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function copySiteWhenStill(origin, dir, { get = fetch, wait = pause, tries = 6 } = {}) {
  for (let left = tries - 1; ; left -= 1) {
    try {
      return await copySite(origin, dir, get);
    } catch (error) {
      if (!left) throw error;
      console.log(`${error.message}. Trying again in 30 seconds, ${left} left.`);
      await wait(30_000);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const origin = process.argv[2] ?? config.origin;
  console.log(`${await copySiteWhenStill(origin, fileURLToPath(new URL("./site", import.meta.url)))} files copied from ${origin}`);
}
