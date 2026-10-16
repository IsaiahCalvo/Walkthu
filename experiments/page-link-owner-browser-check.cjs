/* Actual public-fixture viewer interaction, run by the existing seven-scenario
 * supervisor's fixed optional-script port. No customer assets or authentication. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require(process.env.WALKTHU_PLAYWRIGHT_MODULE || "/workspace/Survey/node_modules/playwright");
const output = path.resolve(process.argv[2] || "/tmp/walkthu-page-link-owner-browser");
const url = process.env.WALKTHU_PAGE_LINK_HOST_URL || "http://127.0.0.1:3057/dev/indoor-page-links/host";
const parsed = new URL(url);
assert(parsed.protocol === "http:" && ["127.0.0.1", "localhost"].includes(parsed.hostname) &&
  parsed.pathname === "/dev/indoor-page-links/host" && !parsed.username && !parsed.password && !parsed.search && !parsed.hash,
"Only the existing loopback public fixture is admitted");
assert(!fs.existsSync(output) || fs.readdirSync(output).length === 0, "Use a fresh output directory");
fs.mkdirSync(output, { recursive: true });
const cases = [
  { name: "overlap-focus-600x900", initialViewport: { width: 1000, height: 1100 }, focusSize: { width: 600, height: 900 }, state: "not-started" },
  { name: "tablet-window-1280x880", initialViewport: { width: 1280, height: 880 }, focusSize: null, state: "not-started" },
];
function publish() { fs.writeFileSync(path.join(output, "progress.json"), JSON.stringify(cases, null, 2)+"\n"); }
publish();
async function settled(page) { await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); }
async function hitTest(locator) {
  return locator.evaluate(node => {
    const box = node.getBoundingClientRect(), x = box.left+box.width/2, y = box.top+box.height/2;
    const hit = document.elementFromPoint(x, y);
    return { unobstructed: !!hit && (hit === node || node.contains(hit)), x, y, width: box.width, height: box.height,
      hitTag: hit?.tagName ?? null, hitLabel: hit?.getAttribute("aria-label") ?? null };
  });
}
async function scenario(browser, specification) {
  specification.state = "running"; publish();
  const context = await browser.newContext({ viewport: specification.initialViewport, reducedMotion: "no-preference" });
  const page = await context.newPage(); page.setDefaultTimeout(15000); page.setDefaultNavigationTimeout(60000);
  const errors = [], consoleErrors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  try {
    await page.route("**/api/walkthroughs/synthetic-page-link-host/annotations?**", route =>
      route.request().method() === "GET" ? route.fulfill({ json: { annotations: [] } }) : route.abort("blockedbyclient"));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.locator('[data-page-key="fixture-pdf:0"] canvas').first().waitFor({ timeout: 60000 });
    await page.waitForFunction(() => document.querySelectorAll("[data-page-key]").length === 3);
    // Match the audited content rectangle through normal browser resizing, never
    // overwrite app geometry/CSS. Record the resulting real browser size too.
    if (specification.focusSize) {
      let matched = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const canvas = await page.getByTestId("viewer-viewport").evaluate(node => {
          const rect = node.parentElement.getBoundingClientRect(); return { width: rect.width, height: rect.height };
        }), current = page.viewportSize();
        assert(canvas, "Actual viewer viewport must exist");
        if (Math.abs(canvas.width-specification.focusSize.width) <= 1 && Math.abs(canvas.height-specification.focusSize.height) <= 1) { matched = true; break; }
        await page.setViewportSize({ width: Math.round(current.width+specification.focusSize.width-canvas.width),
          height: Math.round(current.height+specification.focusSize.height-canvas.height) });
        await settled(page);
      }
      if (!matched) {
        const canvas = await page.getByTestId("viewer-viewport").evaluate(node => {
          const rect = node.parentElement.getBoundingClientRect(); return { width: rect.width, height: rect.height };
        });
        assert(Math.abs(canvas.width-600) <= 1 && Math.abs(canvas.height-900) <= 1, "Audited 600x900 content geometry must be reached");
      }
    }
    const activePage = Number(await page.getByRole("button", { name: "Edit page number", exact: true }).innerText());
    assert([1,2,3].includes(activePage), "Use the actual currently browsed page");
    const toolbarOrder = await page.getByTestId("viewer-toolbar").getByRole("button").evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label")));
    const pinIndex = toolbarOrder.findIndex(label => label === "Pin current tool" || label === "Current tool is pinned");
    assert(pinIndex >= 0 && toolbarOrder[pinIndex+1] === "Link pages", "Link must immediately follow Pin");
    const before = await page.evaluate(() => {
      const viewport = document.querySelector('[data-testid="viewer-viewport"]');
      window.__ownerOriginalPages = [...viewport.querySelectorAll("[data-page-key]")];
      const scroll = []; for (let node = viewport; node; node = node.parentElement) {
        scroll.push({ node, left: node.scrollLeft, top: node.scrollTop }); if (node.dataset.testid === "walkthrough-viewer") break;
      }
      window.__ownerOriginalScroll = scroll;
      return { transform: viewport.firstElementChild?.style.transform ?? null, pageCount: window.__ownerOriginalPages.length };
    });
    await page.getByRole("button", { name: "Link pages", exact: true }).click();
    const overlay = page.getByTestId("viewer-page-link-overlay"), focus = overlay.locator(".plf-focus");
    await overlay.locator('.plh-preview[data-preview-state="ready"]').first().waitFor({ timeout: 30000 });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-testid="viewer-viewport"]')).opacity === "0");
    assert.equal(await page.getByTestId("viewer-viewport").getAttribute("inert"), "");
    assert.equal(await page.getByTestId("viewer-viewport").getAttribute("aria-hidden"), "true");
    assert.equal(await focus.locator(".plf-plan").count(), 1, "Only the selected page is displayed");
    const caption = await overlay.locator(".plf-page-caption").innerText(); assert(caption.startsWith(`Page ${activePage} of `));
    const focusRect = await focus.boundingBox();
    if (specification.focusSize) assert(Math.abs(focusRect.width-600) <= 1 && Math.abs(focusRect.height-900) <= 1, "Actual focus must match the overlap case");
    await page.waitForTimeout(350); // Existing host check: declared240ms fit plus its two entry animation frames.
    const fit = await focus.evaluate(node => {
      const root = node.getBoundingClientRect(), plan = node.querySelector(".plf-plan");
      const contained = [...node.querySelectorAll(".plf-plan,.plf-edge")].every(child => {
        const box = child.getBoundingClientRect(); return box.left >= root.left-1 && box.right <= root.right+1 && box.top >= root.top-1 && box.bottom <= root.bottom+1;
      });
      return { contained, declaredTransition: getComputedStyle(plan).transitionDuration };
    });
    assert(fit.contained && fit.declaredTransition.split(", ").every(value => value === "0.24s"), "Current page fits with the declared focus transition");
    const controls = await focus.locator(".plf-edge").evaluateAll(nodes => nodes.map(node => ({ hit: node.getBoundingClientRect().width,
      height: node.getBoundingClientRect().height, visible: node.querySelector(".plf-edge-disc").getBoundingClientRect().width })));
    assert(controls.length === 4 && controls.every(item => item.hit === 44 && item.height === 44 && item.visible === 28));
    await page.getByRole("button", { name: "New level", exact: true }).click();
    const level = page.getByRole("textbox", { name: "New level name", exact: true }); await level.fill("Unfinished owner UI level");
    await level.evaluate(node => { window.__ownerUnfinishedLevelInput = node; });
    const targetNumber = activePage === 3 ? 1 : 3;
    const availableNumber = [1,2,3].find(number => number !== activePage && number !== targetNumber);
    await page.getByRole("button", { name: "Connect page right", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^Page ${targetNumber},`) }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Add pending connection", exact: true }).click();
    await page.getByRole("button", { name: `Manage right connection to Page ${targetNumber}`, exact: true }).waitFor();
    await level.waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Connect page top", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "Find a page", exact: true }); await search.waitFor();
    const placement = await overlay.locator(".plf-picker-position").getAttribute("data-placement");
    if (specification.focusSize) assert.equal(placement, "anchored", "Exercise the formerly obstructed top-anchored picker");
    const hiddenControls = await overlay.locator("[data-page-link-context-controls]").evaluate(node => ({
      hidden: node.hidden, inert: node.inert, display: getComputedStyle(node).display,
      inputConnected: window.__ownerUnfinishedLevelInput.isConnected, value: window.__ownerUnfinishedLevelInput.value,
    }));
    assert.deepEqual(hiddenControls, { hidden: true, inert: true, display: "none", inputConnected: true, value: "Unfinished owner UI level" });
    const searchHit = await hitTest(search); assert(searchHit.unobstructed, "Top picker search must receive its own pointer hit");
    const neighbor = page.getByRole("button", { name: new RegExp(`^Page ${targetNumber},`) });
    assert((await neighbor.innerText()).includes(`Left → Page ${activePage}`), "Existing candidate neighbors must be visible");
    // Settle lazy thumbnails before measuring the scroll-only transient thumb.
    const previews = overlay.locator(".plf-candidate .plh-preview");
    for (let index = 0; index < await previews.count(); index++) {
      await previews.nth(index).scrollIntoViewIfNeeded(); await previews.nth(index).locator("img").waitFor();
    }
    const list = page.getByRole("region", { name: "Available pages", exact: true }), thumb = overlay.locator('[data-scroll-thumb="vertical"]');
    await list.evaluate(node => { node.scrollTop = 0; }); await settled(page);
    await page.waitForFunction(() => document.querySelector('[data-scroll-thumb="vertical"]').dataset.state === "hidden");
    const overflow = await list.evaluate(node => ({ height: node.clientHeight, scrollHeight: node.scrollHeight }));
    assert(overflow.scrollHeight-overflow.height > 2, "Exercise actual overflow, not a fake scrollbar");
    await list.hover(); await page.mouse.wheel(0, 120);
    await page.waitForFunction(() => document.querySelector('.temporary-scroll-list__viewport').scrollTop > 0);
    const visibleThumb = await thumb.evaluate(node => ({ state: node.dataset.state, width: getComputedStyle(node).width, pointerEvents: getComputedStyle(node).pointerEvents }));
    assert.deepEqual(visibleThumb, { state: "visible", width: "5px", pointerEvents: "none" });
    await page.waitForFunction(() => document.querySelector('[data-scroll-thumb="vertical"]').dataset.state === "hidden");
    await search.fill(String(availableNumber));
    const candidate = page.getByRole("button", { name: new RegExp(`^Page ${availableNumber},`) });
    await candidate.scrollIntoViewIfNeeded(); const candidateHit = await hitTest(candidate);
    assert(candidateHit.unobstructed, "An available candidate must receive its own pointer hit"); await candidate.click();
    assert.equal(await candidate.getAttribute("aria-pressed"), "true");
    await page.screenshot({ path: path.join(output, `${specification.name}-top-picker.png`) });
    await page.getByRole("button", { name: "Close page picker", exact: true }).click();
    await level.waitFor({ state: "visible" }); assert.equal(await level.inputValue(), "Unfinished owner UI level");
    assert(await level.evaluate(node => node === window.__ownerUnfinishedLevelInput), "Restore the same mounted input, not a recreated form");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await overlay.waitFor({ state: "detached" });
    const restored = await page.evaluate(() => ({ pagesConnected: window.__ownerOriginalPages.every(node => node.isConnected),
      transform: document.querySelector('[data-testid="viewer-viewport"]').firstElementChild?.style.transform ?? null,
      scrollChain: window.__ownerOriginalScroll.every(({ node, left, top }) => node.isConnected && node.scrollLeft === left && node.scrollTop === top),
      inert: document.querySelector('[data-testid="viewer-viewport"]').hasAttribute("inert") }));
    assert(restored.pagesConnected && restored.scrollChain && restored.transform === before.transform && !restored.inert, "Exit restores original document, transform and scroll chain");
    assert.deepEqual(errors, []); assert.deepEqual(consoleErrors, []);
    specification.result = { actualBrowserViewport: page.viewportSize(), actualFocusRect: focusRect, activePage, targetNumber, availableNumber,
      toolbarLinkBesidePin: true, originalDocumentHidden: true, fit, controls, placement, hiddenControls,
      searchHit, candidateHit, existingNeighborCaption: true, overflow, visibleThumb, thumbFaded: true,
      unsavedInputRetained: true, restored, pageErrors: errors, consoleErrors };
    specification.state = "passed"; publish();
  } catch (error) {
    specification.state = "failed"; specification.failure = String(error.stack || error); publish();
    await page.screenshot({ path: path.join(output, `${specification.name}-failure.png`) }).catch(() => {}); throw error;
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    for (const specification of cases) await scenario(browser, specification);
    fs.writeFileSync(path.join(output, "results.json"), JSON.stringify({ url, browserVersion: browser.version(), cases,
      evidenceLimits: ["Actual viewer and local authored PDF/image fixtures; browser resize and real pointer hit-testing.",
        "600x900 is focus content, 1280x880 is browser viewport; actual rectangles are recorded separately.",
        "No customer assets, auth/RLS changes, native hardware or positioning accuracy qualification."] }, null, 2)+"\n");
    console.log(JSON.stringify({ passed: cases.length, output }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); fs.writeFileSync(path.join(output, "failure.txt"), String(error.stack || error)+"\n"); process.exitCode = 1; });
