import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Icon from "@/vendor/survey-viewer/src/Icons.jsx";

// Icons.jsx is Walkthru's own stand-in, so a file copied from Survey can name
// an icon it lacks. The button then draws an empty box and nothing else fails.
const root = join(process.cwd(), "src/vendor/survey-viewer/src");

function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return files(path);
    return entry.name.endsWith(".jsx") && path !== join(root, "Icons.jsx") ? [path] : [];
  });
}

function namesIn(source: string): string[] {
  return [...source.matchAll(/<Icon\b[^>]*?\bname=(?:"([^"]+)"|\{([^}]+)\})/g)].flatMap(
    ([, plain, code]) => (plain ? [plain] : [...code.matchAll(/'([^']+)'/g)].map((match) => match[1])),
  );
}

describe("icons the copied Survey files ask for", () => {
  const asked = files(root).flatMap((path) =>
    namesIn(readFileSync(path, "utf8")).map((name) => ({ name, file: relative(root, path) })),
  );

  it("finds the names", () => {
    expect(asked.map((icon) => icon.name)).toContain("pin");
  });

  it("draws every one of them", () => {
    const blank = asked.filter(({ name }) => /^<svg[^>]*><\/svg>$/.test(renderToStaticMarkup(<Icon name={name} />)));
    expect(blank).toEqual([]);
  });
});
