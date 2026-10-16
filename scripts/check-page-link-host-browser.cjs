/* Actual viewer + local PDF/PNG fixtures. No login, customer input or server writes. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require(process.env.WALKTHU_PLAYWRIGHT_MODULE || "/workspace/Survey/node_modules/playwright");

const output = path.resolve(process.argv[2] || "/tmp/walkthu-page-link-host-browser");
const url = process.env.WALKTHU_PAGE_LINK_HOST_URL || "http://localhost:3027/dev/indoor-page-links/host";
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const results = [];
  try {
    for (const viewport of [{ width: 1504, height: 1046 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [], consoleErrors = [];
      page.on("pageerror", error => { errors.push(error.message); fs.appendFileSync(path.join(output, "page-errors.log"), error.stack + "\n"); });
      page.on("console", message => {
        if (message.type() !== "error") return;
        consoleErrors.push(message.text());
        fs.appendFileSync(path.join(output, "console-errors.log"), message.text() + "\n");
      });
      // The fixture has no persisted annotations. This read fixture prevents auth/backend dependencies.
      await page.route("**/api/walkthroughs/synthetic-page-link-host/annotations?**", route => route.fulfill({ json: { annotations: [] } }));
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
      await page.locator('[data-page-key="fixture-pdf:0"] canvas').first().waitFor({ timeout: 120000 });
      await page.waitForFunction(() => document.querySelectorAll("[data-page-key]").length === 3);
      await page.evaluate(() => {
        window.__pageLinkOriginalNodes = [...document.querySelectorAll("[data-page-key]")];
        window.__pageLinkOriginalTransform = document.querySelector('[data-testid="viewer-viewport"] > div').style.transform;
      });
      await page.getByRole("button", { name: "Link pages", exact: true }).click();
      const overlay = page.getByTestId("viewer-page-link-overlay");
      await overlay.locator('.plh-preview[data-preview-state="ready"]').first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(350); // wait for the declared 240 ms fit, then inspect its final geometry
      assert.equal(await page.getByTestId("viewer-viewport").getAttribute("inert"), "");
      const controls = await overlay.locator(".plf-edge").evaluateAll(nodes => nodes.map(node => ({
        width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height,
        visual: node.querySelector(".plf-edge-disc").getBoundingClientRect().width,
      })));
      assert(controls.every(control => control.width === 44 && control.height === 44 && control.visual === 28));
      await page.getByRole("button", { name: "Connect page right", exact: true }).click();
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(output, `host-picker-${viewport.width}.png`) });
      const caption = await overlay.locator(".plf-page-caption").innerText();
      const sourceNumber = Number(caption.match(/Page (\d+)/)[1]);
      const targetNumber = sourceNumber === 3 ? 1 : 3;
      const target = page.getByRole("button", { name: new RegExp(`^Page ${targetNumber},`) });
      await target.locator('.plh-preview[data-preview-state="ready"]').waitFor();
      await target.click();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.getByRole("button", { name: "Add pending connection", exact: true }).click();
      await page.getByRole("button", { name: `Manage right connection to Page ${targetNumber}`, exact: true }).click();
      await page.getByRole("button", { name: `Open Page ${targetNumber}`, exact: true }).click();
      await page.getByRole("button", { name: `Manage left connection to Page ${sourceNumber}`, exact: true }).waitFor();
      await overlay.locator('.plh-preview[data-preview-state="ready"]').first().waitFor();
      await page.waitForTimeout(350);
      const fitted = await overlay.locator(".plf-focus").evaluate(root => {
        const bounds = root.getBoundingClientRect();
        const nodes = [...root.querySelectorAll(".plf-edge,.plf-plan")];
        return nodes.every(node => {
          const box = node.getBoundingClientRect();
          return box.left >= bounds.left - 1 && box.right <= bounds.right + 1 && box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1;
        });
      });
      assert(fitted, "The fitted page and all four controls must stay within their focus viewport");
      const inViewer = await overlay.locator(".plf-focus").evaluate(root => {
        const box = root.getBoundingClientRect();
        const host = root.closest('[data-testid="walkthrough-viewer"]').getBoundingClientRect();
        return box.left >= host.left && box.right <= host.right && box.top >= host.top && box.bottom <= host.bottom;
      });
      assert(inViewer, "Focus must not scroll its clipped ancestor beyond the actual viewer viewport");
      await page.screenshot({ path: path.join(output, `host-linked-${viewport.width}.png`) });
      await page.getByRole("button", { name: "Done", exact: true }).click();
      assert(await page.evaluate(() => window.__pageLinkOriginalNodes.every(node => node.isConnected)));
      assert(await page.evaluate(() => document.querySelector('[data-testid="viewer-viewport"] > div').style.transform === window.__pageLinkOriginalTransform));
      assert.equal(await page.getByTestId("viewer-viewport").getAttribute("inert"), null);
      const saved = await page.evaluate(() => new Promise((resolve, reject) => {
        const request = indexedDB.open("walkthu.viewer-page-links.v1", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("scopes", "readonly");
          const read = tx.objectStore("scopes").getAll();
          tx.oncomplete = () => { const records = read.result; db.close(); resolve(records.map(record => ({ version: record.version, links: record.links.length }))); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      }));
      assert(saved.some(record => record.version === 1 && record.links === 1), "Actual IndexedDB must commit a link");
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('[data-page-key="fixture-pdf:0"] canvas').first().waitFor();
      await page.getByRole("button", { name: "Link pages", exact: true }).click();
      await page.getByRole("button", { name: `Manage right connection to Page ${targetNumber}`, exact: true }).waitFor();
      await page.getByRole("button", { name: "Pan tool", exact: true }).click();
      assert.equal(await page.getByTestId("viewer-page-link-overlay").count(), 0);
      await page.getByRole("button", { name: "Link pages", exact: true }).click();
      await page.getByRole("button", { name: "Replace fixture revision", exact: true }).click();
      await page.getByTestId("viewer-page-link-overlay").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Toggle readonly fixture", exact: true }).click();
      assert.equal(await page.getByRole("button", { name: "Link pages", exact: true }).count(), 0);
      assert.deepEqual(errors, []);
      assert.deepEqual(consoleErrors, [], "Viewer reload must not log hydration or other console errors");
      results.push({ viewport, controls, sourceNumber, targetNumber, restoredMountedNodes: true,
        restoredTransform: true, persistence: "device-only", reopenedSavedLinks: true, readonlyGuard: true, revisionExit: true,
        pageErrors: errors, consoleErrors });
      await page.close();
    }
    fs.writeFileSync(path.join(output, "results.json"), JSON.stringify(results, null, 2) + "\n");
    process.stdout.write(JSON.stringify({ passed: results.length, output }) + "\n");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
