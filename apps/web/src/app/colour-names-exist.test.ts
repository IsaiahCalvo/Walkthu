// @vitest-environment node
//
// KAL-1065: a `var(--name)` nobody defines paints nothing, with no error. Two
// lines and a button fill were missing that way, most of them in parts copied
// from Survey that ask for one of Survey's names.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.(css|tsx?|jsx?)$/.test(f) && !/\.test\.|^test\/|components\/dev\//.test(f))
  .map((f) => join(SRC, f));

it("every colour and size name that is used has a value", () => {
  // PDF.js sets this one itself, on a form field with one box per letter.
  const defined = new Set<string>(["--comb-width"]);
  const used = new Map<string, string>();
  for (const file of [...files, join(SRC, "../index.html")]) {
    const text = readFileSync(file, "utf8");
    for (const [, name] of text.matchAll(/(--[\w-]+)(?:["'\]]|\s|as string)*:/g)) defined.add(name);
    for (const [, name] of text.matchAll(/setProperty\(\s*["'`](--[\w-]+)/g)) defined.add(name);
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const [, name] of code.matchAll(/var\((--[\w-]+)\s*\)/g)) used.set(name, file.slice(SRC.length));
  }
  const missing = [...used].filter(([name]) => !defined.has(name)).map(([name, file]) => `${name} in ${file}`);
  expect(missing).toEqual([]);
});
