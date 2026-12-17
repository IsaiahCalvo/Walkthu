// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
const settings = readFileSync(path.resolve(__dirname, "home/settings-view.tsx"), "utf8");
const host = readFileSync(path.resolve(__dirname, "home-tab-content.tsx"), "utf8");

// M10: Settings on a phone, to Survey's AccountSettings.css, by the names
// Settings already carries (Home is another thread's for now).
describe("Settings on a phone (M10)", () => {
  it("still carries the names the phone look hangs on", () => {
    expect(settings).toContain('aria-labelledby="settings-dialog-title"');
    expect(settings).toContain('aria-label="Settings navigation"');
    expect(settings).toContain('aria-label="Close settings"');
    expect(settings).toContain('data-surface="settings"');
  });

  it("clears the notch, pads the close for a finger and shows Survey's tab strip", () => {
    expect(css).toContain("padding-top: calc(14px + env(safe-area-inset-top, 0px));");
    expect(css).toMatch(/button\[aria-label="Close settings"\]::after \{\s*content: "";\s*position: absolute;\s*inset: -10px;/);
    expect(css).toMatch(/button\[aria-current="page"\] \{[^}]*box-shadow: inset 0 -2px var\(--accent\);/);
    expect(css).toContain("height: min(760px, 90vh);");
  });

  it("fades out as every dialog does, and Back closes it on a phone", () => {
    // It stays while it fades (SettingsView's leaving); Back only while it is open.
    expect(host).toMatch(
      /<DialogExitHost onBack=\{homeSection === "settings" \? \(\) => selectHomeSection\(listSection\) : undefined\}>\s*<SettingsView\s+leaving=\{homeSection !== "settings"\}/,
    );
  });
});
