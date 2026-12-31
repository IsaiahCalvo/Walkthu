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

  it("keeps a file's name and a Category's name in sight", () => {
    expect(source("project-files.tsx")).toContain("@max-[300px]:grid-cols-[24px_32px_minmax(0,1fr)_28px] @max-[300px]:[&>:nth-child(4)]:hidden @max-[300px]:[&>:nth-child(5)]:hidden");
    expect(source("project-app-files.tsx")).toContain("@max-[480px]:pl-[52px] @max-[300px]:pl-0");
    expect(source("../templates/template-category-grid.tsx")).toMatch(/desk:max-\[480px\]:hidden[^"]*" data-category-type-count/);
  });

  it("fills a narrow window with Settings, as Survey does", () => {
    expect(source("../../../app/globals.css")).toMatch(/@media \(max-width: 639px\) \{\s*\[role="dialog"\]\[aria-labelledby="settings-dialog-title"\] \{\s*height: 100dvh;/);
    expect(source("settings-view.tsx")).toContain("compact:w-full compact:rounded-none compact:border-0");
  });

  it("stacks Document access by the window's width, not only on a phone", () => {
    for (const file of ["share-modal.tsx", "guest-links-section.tsx"]) {
      const window = source(`../../viewer/${file}`);
      expect(window).toContain("max-[599px]:");
      expect(window).not.toContain("max-[599px]:phone:");
    }
    expect(source("../../viewer/rail-foot.css")).toMatch(/@media \(max-width: 380px\) \{\s*\.toolbars-menu \.rail-flyout\.toolbars-card/);
  });
});
