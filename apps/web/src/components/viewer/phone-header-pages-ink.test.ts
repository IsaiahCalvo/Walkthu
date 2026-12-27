import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "phone-header-pages.css"), "utf8");

describe("the phone header's page chevrons (Survey mobilePdfViewer.css .mobile-pdf-header__page-nav)", () => {
  it("draw in the quiet ink and the disabled ink, never a see-through copy", () => {
    const nav = css.slice(css.indexOf(".phone-header-pages__nav {"), css.indexOf("}", css.indexOf(".phone-header-pages__nav {")));
    expect(nav).toContain("color: var(--text-3)");
    const disabled = css.slice(css.indexOf(".phone-header-pages__nav:disabled {"), css.indexOf("}", css.indexOf(".phone-header-pages__nav:disabled {")));
    expect(disabled).toContain("color: var(--text-disabled)");
    expect(disabled).not.toContain("opacity");
  });

  it("give their room away on a one-page plan on the smallest phones", () => {
    expect(css).toMatch(/@media \(max-width: 353px\)\s*\{\s*\.phone-header-pages:not\(:has\(\.phone-header-pages__nav:enabled\)\) \.phone-header-pages__nav\s*\{\s*display: none;/);
  });
});

describe("the phone's View card", () => {
  it("never clips the Paper, Lines and Grid cards it opens", () => {
    const at = css.indexOf(".phone-header-pages__menu[data-view] {");
    const view = css.slice(at, css.indexOf("\n}", at));
    expect(view).toContain("transform: none;");
    expect(view).toContain("margin-inline: auto;");
  });

  it("gives Survey's cards the bars they stop at", () => {
    const read = (name: string) => readFileSync(path.resolve(__dirname, name), "utf8");
    const card = readFileSync(path.resolve(__dirname, "../../vendor/survey-viewer/src/components/RailFlyout.jsx"), "utf8");
    expect(card).toContain("querySelector('.mobile-pdf-dock')");
    expect(card).toContain("querySelector('.mobile-pdf-header')");
    expect(read("phone-viewer-dock.tsx")).toContain('className="phone-viewer-dock mobile-pdf-dock"');
    expect(read("viewer-toolbar.tsx")).toContain(" mobile-pdf-header");
  });
});
