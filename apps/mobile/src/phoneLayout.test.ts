import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  HOME_HEADER,
  LIST_PANEL,
  SHEET,
  TAB_BAR,
  VIEWER,
  avatarInitials,
  countLabel,
  hitPad,
  homeTabs,
  pagePillLabel,
  pagePillParts,
  viewerToastChrome,
} from "./phoneLayout";

const SRC = dirname(fileURLToPath(import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("Walkthru's phone layout follows Survey's (KAL-906)", () => {
  it("keeps Survey's phone numbers", () => {
    // Survey: hub.css .mobile-home-tabs, the mobile hub header, .hub-list-panel,
    // mobilePdfViewer.css (.mobile-pdf-sheet, header, rail, dock).
    expect(TAB_BAR).toMatchObject({ height: 56, buttonHeight: 48, buttonRadius: 10, icon: 16, label: 11, activeLine: 2 });
    expect(HOME_HEADER).toMatchObject({ rowHeight: 28, title: 22, avatar: 28, control: 28 });
    expect(LIST_PANEL).toMatchObject({ radius: 10, rowMinHeight: 64, title: 13, meta: 11 });
    expect(SHEET).toMatchObject({ radius: 16, handleWidth: 36, handleHeight: 4, headRow: 44, row: 44, openMs: 260, closeMs: 220 });
    expect(SHEET.curve).toEqual([0.32, 0.72, 0, 1]);
    expect(VIEWER).toMatchObject({ pagePillWidth: 90, railWidth: 36, railChip: 28, dockBar: 36, hubPillMinWidth: 124, hubPillHeight: 30 });
  });

  it("has no Settings tab: Settings opens from the avatar, as in Survey", () => {
    expect(homeTabs(true)).toEqual(["walkthroughs", "projects", "templates"]);
    expect(homeTabs(false)).toEqual(["walkthroughs", "templates"]);
    expect(homeTabs(true)).not.toContain("settings");
  });

  it("pads a 28px control out to Survey's 44px touch", () => {
    expect(hitPad(28)).toBe(8);
    expect(hitPad(44)).toBe(0);
    expect(hitPad(60)).toBe(0);
  });

  it("writes the avatar's letters from the name, else the email", () => {
    expect(avatarInitials("Ada Lovelace", "ada@example.com")).toBe("AL");
    expect(avatarInitials("Mary Ann Evans", null)).toBe("ME");
    expect(avatarInitials("prince", null)).toBe("PR");
    expect(avatarInitials("", "j.doe@example.com")).toBe("JD");
    expect(avatarInitials(null, null)).toBe("?");
  });

  it("labels the page pill n / N and never shows page 0", () => {
    expect(pagePillLabel(0, 3)).toBe("1 / 3");
    expect(pagePillLabel(2, 3)).toBe("3 / 3");
    expect(pagePillLabel(0, 0)).toBe("1 / 1");
    expect(pagePillLabel(9, 3)).toBe("3 / 3");
  });

  it("hangs the plan's toasts under the header and the strip, right of the rail, as Survey's", () => {
    expect(viewerToastChrome(false, true)).toEqual({ top: 44, left: 44 });
    expect(viewerToastChrome(true, true)).toEqual({ top: 80, left: 44 });
    // The rail under the Pages panel's scrim: the ordinary gutter.
    expect(viewerToastChrome(true, false)).toEqual({ top: 80, left: 16 });
  });

  it("splits the pill into the ordinal (text-1) and the total (text-2), as Survey draws it", () => {
    expect(pagePillParts(1, 12)).toEqual({ current: 2, total: 12 });
    expect(pagePillParts(40, 12)).toEqual({ current: 12, total: 12 });
  });

  it("counts like Survey's Home title", () => {
    expect(countLabel(1, "walkthrough")).toBe("1 walkthrough");
    expect(countLabel(4, "walkthrough")).toBe("4 walkthroughs");
    expect(countLabel(2, "category", "categories")).toBe("2 categories");
  });

  it("uses Survey's corners and no uppercase labels anywhere in the phone app", () => {
    const theme = readFileSync(join(SRC, "theme.ts"), "utf8");
    expect(theme).toMatch(/export const radius = radii\.control;/);
    expect(theme).toMatch(/control: 6,/);
    expect(theme).toMatch(/sheet: 16,/);
    for (const file of sourceFiles(SRC)) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/textTransform:\s*"uppercase"/);
    }
  });

  it("draws the chosen tab and chips without an accent wash", () => {
    const tabBar = readFileSync(join(SRC, "features/shell/TabBar.tsx"), "utf8");
    expect(tabBar).toMatch(/tabActive: \{ backgroundColor: colors\.paperRaised2 \}/);
    const ui = readFileSync(join(SRC, "components/ui.tsx"), "utf8");
    expect(ui).not.toMatch(/iconButtonActive: \{ backgroundColor: colors\.accentTint \}/);
    for (const name of ["features/dashboard/DashboardScreen.tsx", "features/capture/CaptureScreen.tsx", "features/capture/CategoryChips.tsx"]) {
      expect(readFileSync(join(SRC, name), "utf8"), name).not.toMatch(/Selected: \{ borderColor: colors\.accent, backgroundColor: colors\.accentTint \}/);
    }
  });
});

describe("Walkthru's first tab is Documents, as in Survey", () => {
  it("names the tab, the Home title and its search Documents", () => {
    const tabBar = readFileSync(join(SRC, "features/shell/TabBar.tsx"), "utf8");
    expect(tabBar).toMatch(/walkthroughs: \{ label: "Documents"/);
    const home = readFileSync(join(SRC, "features/dashboard/DashboardScreen.tsx"), "utf8");
    expect(home).toMatch(/<HomeHeader title="Documents"/);
    expect(home).toMatch(/label="Search documents and labels"/);
    expect(home).not.toMatch(/title="Walkthroughs"/);
  });
});

describe("Mobile copy uses device-neutral wording", () => {
  it("keeps phone-specific wording out of text and messages", () => {
    const matches: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
      function visit(node: ts.Node) {
        if ((ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node))
          && /\bthis\s+phone\b/i.test(node.text)) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
          matches.push(`${file}:${line + 1}`);
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    expect(matches).toEqual([]);
  });
});
