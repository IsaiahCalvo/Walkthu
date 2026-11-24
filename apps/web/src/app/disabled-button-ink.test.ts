// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
const classes = readFileSync(
  new URL("../components/upload/home/home-control-classes.ts", import.meta.url),
  "utf8",
);

// Suite rules, states table: disabled is dimmed ink, never invisible. The
// accent rule in globals.css paints on-accent words on any coral-filled
// button, and sits outside Tailwind's layer, so a filled button that drops
// its fill when disabled needs its disabled ink set beside that rule.
describe("a disabled filled button keeps readable words", () => {
  it("the primary and danger buttons drop their fill to the panel when disabled", () => {
    expect(classes).toMatch(/primary: "[^"]*disabled:bg-\[var\(--bg-elev-1\)\]/);
    expect(classes).toMatch(/danger: "[^"]*disabled:bg-\[var\(--bg-elev-1\)\]/);
  });

  it("globals.css gives those buttons the disabled ink, after the accent words rule", () => {
    const accentWords = css.indexOf("color: var(--on-accent, #131315);");
    const disabledInk = css.indexOf(
      ':where([class*="disabled:bg-[var(--bg-elev-1)]"]):disabled {\n  color: var(--disabled-ink);',
    );
    expect(accentWords).toBeGreaterThan(-1);
    expect(disabledInk).toBeGreaterThan(accentWords);
  });
});
