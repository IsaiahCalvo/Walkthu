#!/usr/bin/env node
// Writes desktop-sw.js into a finished site build:
//   node desktop/make-worker.mjs <built site folder>
// It lists every file of the build and names the build after their contents, so
// a deploy that changes nothing gives the same worker and downloads nothing.
// An app that keeps its own data too has it in worker-data.js, which goes after
// worker.js. `notKept` in app.config.cjs names files the desktop app never needs.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import config from "./app.config.cjs";

const WORKER = "desktop-sw.js";
// Settings for the host, and what a page never asks for: a licence with no
// file ending reads as a page of the app, which would fail the whole install.
const SKIP = [/^_/, /(^|\/)\./, /(^|\/)[^./]+$/, /(^|\/)404\.html$/, /\.map$/, /^desktop-sw\.js$/];

export function siteFiles(dir, notKept = []) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .filter((name) => ![...SKIP, ...notKept].some((rule) => rule.test(name)))
    .sort();
}

const data = new URL("./worker-data.js", import.meta.url);

export function makeWorker(dir, notKept = config.notKept) {
  const template = readFileSync(new URL("./worker.js", import.meta.url), "utf8")
    + (existsSync(data) ? readFileSync(data, "utf8") : "");
  const names = siteFiles(dir, notKept);
  if (!names.includes("index.html")) throw new Error(`${dir} has no index.html`);
  const hash = createHash("sha256").update(template);
  for (const name of names) hash.update(name).update(readFileSync(path.join(dir, name)));
  const files = names.map((name) => (name === "index.html" ? "/" : `/${name}`));
  const text = `const BUILD = ${JSON.stringify(hash.digest("hex").slice(0, 16))};\nconst FILES = ${JSON.stringify(files)};\n${template}`;
  writeFileSync(path.join(dir, WORKER), text);
  return files.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] ?? "");
  console.log(`${WORKER}: ${makeWorker(dir)} files kept by the desktop app`);
}
