// KAL-931 P10: a field under 16px makes iOS zoom the page on focus. Every
// phone field is held at 16px (Survey's rule), on the suite's phone rule.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { DIALOG_INPUT } from "@/components/dialog-look";

const root = join(__dirname, "..");
const css = readFileSync(join(root, "app/phone-fields.css"), "utf8");

describe("phone fields are 16px", () => {
  it("holds every text field, text area and pick list at 16px on the phone rule", () => {
    const block = css.slice(css.indexOf(`@media ${PHONE_LAYOUT_MEDIA} {`));
    expect(block.length).toBeGreaterThan(0);
    expect(block).toMatch(/input:not\([^)]*\[type="checkbox"\][^)]*\[type="range"\][^)]*\),\s*textarea,\s*select \{\s*font-size: 16px;/);
    // Outside any cascade layer, so it wins over a field's Tailwind size.
    expect(css).not.toMatch(/@layer/);
  });

  it("is loaded with the app, after the app's own styles", () => {
    const main = readFileSync(join(root, "main.tsx"), "utf8");
    const globals = main.indexOf('import "./app/globals.css";');
    const phone = main.indexOf('import "./app/phone-fields.css";');
    expect(globals).toBeGreaterThan(-1);
    expect(phone).toBeGreaterThan(globals);
  });

  it("names it on the dialog field and the Templates fields too", () => {
    expect(DIALOG_INPUT).toContain("phone:text-[16px]");
    for (const file of [
      "components/upload/templates/template-category-grid.tsx",
      "components/upload/templates/template-appearance-editor.tsx",
      "components/upload/templates/template-editor-header.tsx",
    ]) {
      expect(readFileSync(join(root, file), "utf8"), file).toContain("phone:text-[16px]");
    }
  });
});
