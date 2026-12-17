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
