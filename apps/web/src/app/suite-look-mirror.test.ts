// KAL-966: the suite colour and motion file is Survey's own, byte for byte.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { suiteTokenValues } from "../test/globals-css";
import * as suiteIcons from "../vendor/survey-look/suiteIcons.js";
import type { SuiteIconShape } from "../vendor/survey-look/suiteIcons.js";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url));
const manifest = JSON.parse(read("../vendor/survey-look/manifest.json").toString("utf8")) as {
  files: Record<string, string>;
};

describe("the suite icon file (KAL-1023)", () => {
  it("is Survey's copy, unedited", () => {
    const bytes = read("../vendor/survey-look/suiteIcons.js");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(manifest.files["src/utils/suiteIcons.js"]);
  });

  it("is what every tool glyph file holds", () => {
    const icons = suiteIcons as Record<string, SuiteIconShape>;
    const names = readdirSync(new URL("../../public/survey-icons/tools/", import.meta.url)).filter((name) => name.endsWith(".svg"));
    const glyphs = new Set(Object.values(icons).map(({ box, body }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>\n`));
    expect(names.length).toBeGreaterThan(40);
    expect(names.filter((name) => !glyphs.has(read(`../../public/survey-icons/tools/${name}`).toString("utf8")))).toEqual([]);
  });
});

describe("the rule for black pictures on Dark pages (KAL-1018)", () => {
  it("is Survey's copy, unedited", () => {
    const bytes = read("../vendor/survey-look/lightInkPictures.js");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(manifest.files["src/utils/lightInkPictures.js"]);
  });
});

describe("what a page taken out of a PDF takes along (KAL-1055)", () => {
  it("is Survey's copy, unedited", () => {
    const bytes = read("../vendor/survey-look/pdfOwnPictures.js");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(manifest.files["supabase/functions/_shared/suite/pdfOwnPictures.js"]);
  });
});

describe("the sizes of the bars and rails (KAL-1023)", () => {
  it("come from the suite file, never typed here", () => {
    const css = read("./globals.css").toString("utf8");
    for (const [name, size] of [["bar-h", "tool-bar"], ["control", "tool-button"], ["glyph", "tool-icon"], ["gap", "tool-gap"]]) {
      expect(css).toContain(`--chrome-${name}: var(--kv-size-${size});`);
    }
    expect(read("../components/tab-shell/tab-pill.tsx").toString("utf8")).toContain("var(--kv-size-tab-text)");
  });
});

describe("the suite colour and motion file", () => {
  it("is Survey's copy, unedited", () => {
    const bytes = read("../vendor/survey-look/suite-tokens.css");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(manifest.files["src/styles/suite-tokens.css"]);
  });

  it("is loaded by globals.css, and every name globals.css points at is in it", () => {
    const css = read("./globals.css").toString("utf8");
    expect(css).toContain('@import "../vendor/survey-look/suite-tokens.css";');
    const values = suiteTokenValues();
    const used = [...css.matchAll(/var\((--kv-[\w-]+)\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(40);
    expect(used.filter((name) => !values.has(name))).toEqual([]);
  });

  it("gives Walkthru coral in both modes", () => {
    const css = read("./globals.css").toString("utf8");
    expect(css).toContain("--accent: var(--kv-dark-walkthru-accent);");
    expect(css).toContain("--accent: var(--kv-light-walkthru-accent);");
  });
});
