import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// KAL-991: a phone's browser is sent on by get-app.html. The two scripts are
// Survey's, byte for byte (its tests/phoneGate.test.mjs covers what they do):
// change them in Survey first, copy them here, then update the sums.
const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const sum = (path: string): string => createHash("sha256").update(read(path)).digest("hex");

describe("a phone's browser and Walkthru", () => {
  it("loads the gate before any other script, switched off until the owner says so", () => {
    const html = read("index.html");
    const tag = html.indexOf('<script src="/phone-gate.js" data-app="walkthru" data-on="no"></script>');
    expect(tag).toBeGreaterThan(0);
    expect(html.indexOf("<script")).toBe(tag);
  });

  it("lets iPhone and Android open the same links in the installed app", () => {
    const [{ appIDs, components }] = JSON.parse(read("public/.well-known/apple-app-site-association")).applinks.details;
    const { ios, android } = JSON.parse(read("../mobile/app.json")).expo;
    expect(appIDs).toEqual([`${ios.appleTeamId}.${ios.bundleIdentifier}`]);
    type Component = { "/": string; exclude?: boolean };
    const pages = (components as Component[]).filter((entry) => !entry.exclude).map((entry) => entry["/"]);
    type Data = { host: string; path?: string; pathPrefix?: string };
    const [filter] = android.intentFilters as Array<{ autoVerify: boolean; data: Data[] }>;
    expect(filter.autoVerify).toBe(true);
    expect(new Set(filter.data.map((entry) => entry.host))).toEqual(new Set(["walkthru.kalvoe.com"]));
    expect(filter.data.map((entry) => entry.path ?? `${entry.pathPrefix}*`).sort()).toEqual([...pages].sort());
    // A reset, a confirm or a sign-in return finishes in the browser it began in.
    expect(pages.some((page) => page.startsWith("/auth/") || page.includes("privacy"))).toBe(false);
  });

  it("carries Survey's scripts unchanged", () => {
    expect(sum("public/phone-gate.js")).toBe("6e95d8f0ae8d78172b2384cc1ecdb31f9bda3f61504cf86549d15d1a25a5d27d");
    expect(sum("public/get-app.js")).toBe("83dafa8ce583406174fb0c4dbb8ca30a0b1d2652f4f51cc3ec3c5dcf42754d0a");
  });

  it("names Walkthru on the page a phone gets, with no inline script (the page rules block it)", () => {
    const page = read("public/get-app.html");
    expect(page).toContain('<html lang="en" data-app="walkthru">');
    expect(page).toContain("<title>Walkthru</title>");
    expect(page).not.toContain("<script>");
  });
});
