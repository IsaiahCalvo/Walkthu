import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { listFiles, packPhonePlan, readBridgeVersion } from "./pack-phone-plan.mjs";

const require = createRequire(import.meta.url);

function fakeDist() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phone-plan-dist-"));
  fs.mkdirSync(path.join(dir, "assets/pdfjs-6.4.299/wasm"), { recursive: true });
  fs.writeFileSync(path.join(dir, "phone-plan.html"), '<script defer src="./assets/a.js"></script>');
  fs.writeFileSync(path.join(dir, "assets/a.js"), "console.log(1)");
  fs.writeFileSync(path.join(dir, "assets/pdfjs-6.4.299/wasm/x.wasm"), Buffer.from([0, 97, 115, 109]));
  return dir;
}

test("reads the bridge version from the shared source as text", () => {
  assert.equal(readBridgeVersion("export const PHONE_PLAN_BRIDGE_VERSION = 7;"), 7);
  assert.equal(typeof readBridgeVersion(), "number");
  assert.throws(() => readBridgeVersion("nothing"), /PHONE_PLAN_BRIDGE_VERSION/);
});

test("packs the built page into one zip and a manifest, the same bytes every time", async () => {
  const dist = fakeDist();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "phone-plan-out-"));
  assert.deepEqual(listFiles(dist), ["assets/a.js", "assets/pdfjs-6.4.299/wasm/x.wasm", "phone-plan.html"]);
  const first = await packPhonePlan({ distDir: dist, outDir: out, bridgeVersion: 1, build: "abc" });
  const zipBytes = fs.readFileSync(path.join(out, "phone-plan.zip"));
  const manifest = JSON.parse(fs.readFileSync(path.join(out, "phone-plan.json"), "utf8"));
  assert.deepEqual(manifest, first);
  assert.equal(manifest.bridgeVersion, 1);
  assert.equal(manifest.files, 3);
  assert.equal(manifest.entry, "phone-plan.html");
  assert.equal(manifest.bytes, zipBytes.length);
  assert.match(manifest.hash, /^[0-9a-f]{32}$/);

  const again = await packPhonePlan({ distDir: dist, outDir: out, bridgeVersion: 1, build: "abc" });
  assert.equal(again.hash, first.hash);

  const JSZip = require("jszip");
  const zip = await JSZip.loadAsync(zipBytes);
  assert.equal(await zip.file("phone-plan.html").async("string"), '<script defer src="./assets/a.js"></script>');
  assert.deepEqual([...(await zip.file("assets/pdfjs-6.4.299/wasm/x.wasm").async("uint8array"))], [0, 97, 115, 109]);
});

test("refuses to pack a page that was not built", async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "phone-plan-empty-"));
  await assert.rejects(packPhonePlan({ distDir: empty, outDir: empty, bridgeVersion: 1 }), /build:phone-plan/);
});

test("an EAS build of any profile fails when the page can't be packed", () => {
  const script = fileURLToPath(new URL("./pack-phone-plan.mjs", import.meta.url));
  const missing = fs.mkdtempSync(path.join(os.tmpdir(), "phone-plan-none-"));
  for (const profile of ["production", "nightly"]) {
    const run = spawnSync(process.execPath, [script, "--eas", "--if-possible"], {
      env: { ...process.env, EAS_BUILD_PROFILE: profile, PHONE_PLAN_DIST: missing },
      encoding: "utf8",
    });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /build:phone-plan/);
  }
});
