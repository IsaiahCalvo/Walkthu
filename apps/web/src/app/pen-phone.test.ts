import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { DESKTOP_LAYOUT_MEDIA, PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";

// KAL-1018: a phone with a pen (Galaxy Ultra) tells the browser it has a pen
// and no finger. Rules for a finger also ask whether anything hovers. The step
// is Survey's own file (postcss-pen-phone.cjs).
const penPhone = createRequire(import.meta.url)("../../postcss-pen-phone.cjs");
const run = async (media: string) =>
  (await postcss([penPhone()]).process(`@media ${media}{a{b:c}}`, { from: undefined })).css.replace(/^@media |\{a\{b:c\}\}$/g, "");

describe("a phone with a pen", () => {
  it("gets the sizes meant for a finger", async () => {
    expect(await run("(pointer: coarse)")).toBe("(pointer: coarse), (hover: none)");
    expect(await run("(max-width: 700px), (pointer: coarse)")).toBe("(max-width: 700px), (pointer: coarse), (hover: none)");
    expect(await run("(hover: none) and (pointer: coarse)")).toBe("(hover: none) and (pointer: coarse), (hover: none)");
  });

  it("leaves the phone layout's own rule and rules for a mouse as written", async () => {
    for (const media of [PHONE_LAYOUT_MEDIA, DESKTOP_LAYOUT_MEDIA, "(hover: hover) and (pointer: fine)"]) {
      expect(await run(media)).toBe(media);
    }
  });

  it("is asked for the same way in the code, never a finger alone", () => {
    const bare: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== "vendor") walk(path);
        } else if (/\.tsx?$/.test(name) && !/\.test\./.test(name) && /matchMedia(\?\.)?\((['"])\(pointer: ?coarse\)\2\)/.test(readFileSync(path, "utf8"))) bare.push(name);
      }
    };
    walk(join(__dirname, ".."));
    expect(bare).toEqual([]);
  });

  it("runs in the build", () => {
    expect(readFileSync(join(__dirname, "../../postcss.config.mjs"), "utf8")).toContain("./postcss-pen-phone.cjs");
  });
});
