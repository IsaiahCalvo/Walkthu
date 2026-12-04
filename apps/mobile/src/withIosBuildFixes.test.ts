import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const require = createRequire(import.meta.url);
const withIosBuildFixes = require("../plugins/withIosBuildFixes.js");

it("preserves Expo's scene lifecycle and patches the SDK 58 Podfile once", async () => {
  const ios = mkdtempSync(join(tmpdir(), "walkthru-ios-template-"));
  try {
    const template = require.resolve("expo/template.tgz");
    const nativeFiles = [
      "HelloWorld/AppDelegate.swift",
      "HelloWorld/SceneDelegate.swift",
      "HelloWorld/Info.plist",
    ];
    execFileSync("tar", [
      "-xzf", template, "-C", ios, "--strip-components", "2",
      ...[...nativeFiles, "Podfile"].map((file) => `package/ios/${file}`),
    ]);

    const read = (file: string) => readFileSync(join(ios, file), "utf8");
    const originalFiles = nativeFiles.map(read);
    const originalPodfile = read("Podfile");
    const config = withIosBuildFixes({ name: "Walkthrough", slug: "walkthrough" });
    expect(Object.keys(config.mods.ios)).toEqual(["dangerous"]);

    const run = () => config.mods.ios.dangerous({
      ...config,
      modRequest: { platformProjectRoot: ios },
      modResults: {},
    });
    await run();
    const patched = read("Podfile");
    expect(patched).not.toBe(originalPodfile);
    expect(patched.match(/IPHONEOS_DEPLOYMENT_TARGET'\] = '15\.1'/g)).toHaveLength(1);

    await run();
    expect(read("Podfile")).toBe(patched);
    expect(nativeFiles.map(read)).toEqual(originalFiles);
  } finally {
    rmSync(ios, { recursive: true, force: true });
  }
});
