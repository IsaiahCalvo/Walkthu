// Walkthru #971 (item 2): the tester saw no hover or press on the details
// card's round Retry button because its background stays transparent. The
// app paints every button's hover and press as an inset shadow (globals.css,
// "--state-fill-hover" and "--state-fill-press"), and in Chromium Retry reads
// rgba(255,255,255,0.035) on hover and rgba(0,0,0,0.32) on press, as the Go
// to Home links that passed. This keeps Retry inside that rule: no opt-out
// and no fill of its own that would replace it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const rail = readFileSync(path.resolve(__dirname, "sync-status-rail.tsx"), "utf8");
const globals = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");

it("leaves Retry on the app's own hover and press tint", () => {
  const retry = rail.match(/<button[^>]*?aria-label="Retry now"[\s\S]*?className="([^"]*)"/);
  expect(retry).not.toBeNull();
  const [tag, className] = retry!;
  expect(tag).not.toContain("data-plain-states");
  expect(className).not.toMatch(/(hover|active):bg-/);
  expect(className).not.toMatch(/shadow/);
  expect(globals).toMatch(/:hover \{\n {4}box-shadow:\n {6}inset 0 0 0 999px var\(--state-fill-hover\)/);
  expect(globals).toMatch(/:active \{\n {2}transition-duration: 0s;\n {2}box-shadow:\n {4}inset 0 0 0 999px var\(--state-fill-press\)/);
});
