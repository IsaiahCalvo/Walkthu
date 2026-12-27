// Suite keyboard pass (Dec 8): text fields reached with Tab showed only a
// lighter edge, not the 2px ring the rules ask for. A field reached with the
// keyboard now shows the ring; one clicked into keeps its edge only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

describe("text fields show the 2px ring from the keyboard", () => {
  const start = css.indexOf('html[data-focus-ring="keyboard"]\n  :is(');
  const rule = css.slice(start, css.indexOf("}", start) + 1);

  it("rings text inputs, text areas and editable text", () => {
    expect(start).toBeGreaterThan(-1);
    expect(rule).toContain("textarea");
    expect(rule).toContain('[contenteditable="true"]');
    expect(rule).toMatch(/input:not\(/);
    expect(rule).toContain("outline: 2px solid var(--focus");
    expect(rule).toContain("outline-offset: 1px");
  });

  it("rings drop-downs too, over their own outline-none (#700)", () => {
    expect(rule).toMatch(/^\s*select,$/m);
  });

  it("only while focus moves by keyboard, never after a click", () => {
    expect(rule.startsWith('html[data-focus-ring="keyboard"]')).toBe(true);
    expect(rule).toContain(":focus-visible");
  });

  it("leaves checkboxes and buttons to the controls' own ring", () => {
    for (const type of ["checkbox", "radio", "button", "submit"]) {
      expect(rule).toContain(`[type="${type}"]`);
    }
  });

  it("a click or a tap shows the caret only, not the browser's ring", () => {
    const at = css.indexOf("only, as in Survey; the Tab ring is below");
    const tapped = css.slice(at, css.indexOf("}", at) + 1);
    expect(at).toBeGreaterThan(-1);
    expect(tapped).toMatch(/textarea,[\s\S]*input:not\(\[type="checkbox"\], \[type="radio"\], \[type="range"\][\s\S]*:focus \{\s*outline: none;/);
  });
});
