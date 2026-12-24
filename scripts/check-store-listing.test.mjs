import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// The stores cut or refuse text over these lengths (KAL-882).
const LIMITS = {
  "en-US/name.txt": 30,
  "en-US/subtitle.txt": 30,
  "en-US/keywords.txt": 100,
  "en-US/promotional_text.txt": 170,
  "en-US/description.txt": 4000,
  "android/en-US/title.txt": 30,
  "android/en-US/short_description.txt": 80,
  "android/en-US/full_description.txt": 4000,
  "android/en-US/changelogs/default.txt": 500,
};

test("the store listing fits, uses the suite's words and names no price", () => {
  for (const [file, limit] of Object.entries(LIMITS)) {
    const text = fs.readFileSync(new URL(`../fastlane/metadata/${file}`, import.meta.url), "utf8").trim();
    assert.ok(text.length > 0 && text.length <= limit, `${file} has ${text.length} characters, the limit is ${limit}`);
    // SUITE-RULES, Shared words: a Node is never a pin.
    assert.doesNotMatch(text, /\bpins?\b/i, file);
    assert.doesNotMatch(text, /\$|\bPro\b|upgrade|price/i, file);
  }
});
