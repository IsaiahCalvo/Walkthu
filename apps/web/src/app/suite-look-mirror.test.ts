// KAL-966: the suite colour and motion file is Survey's own, byte for byte.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { suiteTokenValues } from "../test/globals-css";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url));
const manifest = JSON.parse(read("../vendor/survey-look/manifest.json").toString("utf8")) as {
  files: Record<string, string>;
};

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
