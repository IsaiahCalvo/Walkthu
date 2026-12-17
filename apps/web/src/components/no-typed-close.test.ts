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

  it("draws no cross by hand either: only CloseIcon holds the cross path", () => {
    // The two strokes of an X, in the spellings the app has used.
    const cross = /d="(?:M4 4l8 8M12 4l-8 8|M6 6l12 12M18 6 6 18|M6 6l12 12M6 18 18 6|m6 6 12 12M18 6 6 18|M6 6L18 18M18 6L6 18)"/;
    const offenders = files.filter((file) => {
      const rel = path.relative(root, file).split(path.sep).join("/");
      if (rel.startsWith("upload/home/")) return false;
      if (rel === "ui/action-icons.tsx") return false;
      return cross.test(readFileSync(file, "utf8"));
    });
    expect(offenders).toEqual([]);
  });
});
