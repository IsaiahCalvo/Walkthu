// globals.css with the suite file's --kv-* values written in, for tests
// that read a colour or a time off globals.css (KAL-966: Walkthru's names
// point at apps/web/src/vendor/survey-look/suite-tokens.css).
import { readFileSync } from "node:fs";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

export function suiteTokenValues(): Map<string, string> {
  const values = new Map<string, string>();
  for (const m of read("../vendor/survey-look/suite-tokens.css").matchAll(/^\s*(--kv-[\w-]+):\s*([^;]+);/gm)) {
    if (!values.has(m[1])) values.set(m[1], m[2].trim());
  }
  return values;
}

/** globals.css, each `var(--kv-dark-…)`, `var(--kv-light-…)` or `var(--kv-motion-…)` replaced by its value. */
export function readGlobalsCss(): string {
  const values = suiteTokenValues();
  return read("../app/globals.css").replace(/var\((--kv-(?:dark|light|motion)-[\w-]+)\)/g, (whole, name: string) => values.get(name) ?? whole);
}
