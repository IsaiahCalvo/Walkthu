// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// One close glyph (KAL-945 m7, Survey's one `close` icon): a button's cross
// is the shared CloseIcon (components/ui/action-icons.tsx), never a typed ×.
// Home is another thread's for now.
const root = path.resolve(__dirname);
const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.tsx$/.test(name) && !/\.test\./.test(name)) files.push(full);
  }
};
walk(root);

describe("no typed close glyphs (m7)", () => {
  it("draws every close or remove cross with the shared icon", () => {
    const offenders = files.filter((file) => {
      const rel = path.relative(root, file).split(path.sep).join("/");
      if (rel.startsWith("upload/home/")) return false;
      return /\n[ \t]*×\n[ \t]*<\/button>/.test(readFileSync(file, "utf8"));
    });
    expect(offenders).toEqual([]);
  });
});
