import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// KAL-991: a phone's browser is sent to get-app.html. The two scripts are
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

  it("carries Survey's scripts unchanged", () => {
    expect(sum("public/phone-gate.js")).toBe("c152dece64187a0585b5156676bfd9d22b94aa810a09dd72d4ffe3b80baa4f7c");
    expect(sum("public/get-app.js")).toBe("9816b91a32aacb5ae572128a1f60493bde1f48546f189f702ad886bfc61956e6");
  });

  it("names Walkthru on the page a phone gets, with no inline script (the page rules block it)", () => {
    const page = read("public/get-app.html");
    expect(page).toContain('<html lang="en" data-app="walkthru" data-app-store="" data-google-play="">');
    expect(page).toContain("<title>Walkthru</title>");
    expect(page).not.toContain("<script>");
  });
});
