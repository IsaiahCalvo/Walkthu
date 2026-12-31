import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = (name: string) => readFileSync(join(__dirname, name), "utf8");

describe("Home in a third of an iPad's screen", () => {
  it("makes the side menu icons only, as wide as a document's rail", () => {
    const css = source("home-narrow.css");
    expect(css).toMatch(/@media \(max-width: 480px\)[\s\S]*\[data-home-rail\] \{\s*width: 48px;/);
    expect(source("home-sidebar.tsx")).toContain('import "./home-narrow.css";');
    expect(source("home-sidebar.tsx")).toContain('data-home-rail=""');
  });
});
