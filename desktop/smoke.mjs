#!/usr/bin/env node
// Opens the desktop app on a computer that has never been online with it, then
// again, and checks the app shows both times:
//   node desktop/smoke.mjs [packaged app] [--text "words the first screen shows"]
// With no packaged app it runs this folder. Playwright comes from the repo.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf("--text");
const words = at >= 0 ? args.splice(at, 2)[1] : null;
const packaged = args[0] ? path.resolve(args[0]) : null;
const profile = mkdtempSync(path.join(os.tmpdir(), "desktop-smoke-"));

async function open(label) {
  const app = await _electron.launch({
    executablePath: packaged ?? createRequire(import.meta.url)("electron"),
    args: [...(process.platform === "linux" ? ["--no-sandbox", "--disable-gpu"] : []), ...(packaged ? [] : [HERE])],
    // Nothing answers on port 9: the same as a site that can't be reached.
    env: { ...process.env, KALVOE_DESKTOP_PROFILE: profile, KALVOE_DESKTOP_ORIGIN: "http://localhost:9" },
  });
  try {
    const page = await app.firstWindow();
    page.on("pageerror", (error) => console.log(`  page error: ${error.message}`));
    await page.waitForFunction((text) => (text ? document.body?.innerText.includes(text) : (document.body?.innerText.trim().length ?? 0) > 40), words, { timeout: 60_000 });
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => Boolean(navigator.serviceWorker.controller)), null, { timeout: 60_000 });
    // Without this mark the app would open the installer's copy every time, and never a newer version.
    for (let i = 0; i < 50 && !existsSync(path.join(profile, "files-kept")); i++) await new Promise((resolve) => setTimeout(resolve, 200));
    if (!existsSync(path.join(profile, "files-kept"))) throw new Error("the app never heard that its files are kept");
    if (process.env.SMOKE_SHOTS) await page.screenshot({ path: path.join(process.env.SMOKE_SHOTS, `${label}.png`) });
    console.log(`PASS ${label}: ${(await page.title())}`);
  } finally {
    await app.close();
  }
}

try {
  await open("first-start-with-no-internet");
  await open("opened-again-with-no-internet");
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
