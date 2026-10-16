/* Actual viewer/PDF/provider integration, synthetic browser XR hardware only. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { readArchiveJournal } = require("./session-archive-browser-reader.cjs");
const { chromium } = require(process.env.WALKTHU_PLAYWRIGHT_MODULE || "/workspace/Survey/node_modules/playwright");

const output = path.resolve(process.argv[2] || "/tmp/walkthu-indoor-runtime-browser");
const url = process.env.WALKTHU_INDOOR_RUNTIME_URL || "http://localhost:3031/dev/indoor-page-links/host";
assert(!fs.existsSync(output) || fs.readdirSync(output).length === 0, "Use a fresh output directory");
fs.mkdirSync(output, { recursive: true });

function installSyntheticXR() {
  const fixture = window.__walkthuSyntheticXR = { pose: { x: 0, y: 1.7, z: 0 }, frames: 0,
    emulatedPosition: false, sessions: [], requests: [], ended: 0, lostContexts: 0, clearedFrames: 0,
    deferNextRequest: false, pendingGrants: [] };
  class Session extends EventTarget {
    constructor() {
      super(); this.visibilityState = "visible"; this.domOverlayState = { type: "screen" };
      this.reference = new EventTarget(); this.callbacks = new Set(); this.closed = false; this.endCalls = 0;
    }
    requestReferenceSpace(type) { fixture.referenceType = type; return Promise.resolve(this.reference); }
    requestAnimationFrame(callback) {
      const id = window.requestAnimationFrame(time => {
        this.callbacks.delete(id);
        if (this.closed) return;
        fixture.frames++;
        // Deliberately omit predictedDisplayTime: the actual provider must retain unknown source time.
        callback(time, { getViewerPose: () => fixture.pose ? {
          emulatedPosition: fixture.emulatedPosition, transform: { position: { ...fixture.pose } },
        } : null });
      });
      this.callbacks.add(id); return id;
    }
    cancelAnimationFrame(id) { window.cancelAnimationFrame(id); this.callbacks.delete(id); }
    updateRenderState(state) { fixture.layerWasSet = !!state.baseLayer; }
    async end() {
      this.endCalls++;
      if (this.closed) return;
      fixture.ended++; this.closed = true;
      for (const id of this.callbacks) window.cancelAnimationFrame(id);
      this.callbacks.clear(); this.dispatchEvent(new Event("end"));
    }
  }
  Object.defineProperty(navigator, "xr", { configurable: true, value: {
    isSessionSupported: async () => true,
    requestSession: (mode, options) => {
      const root = options.domOverlay?.root;
      fixture.requests.push({ mode, requiredFeatures: options.requiredFeatures,
        optionalFeatures: options.optionalFeatures,
        overlayHasLocationControls: !!root && root.textContent.includes("I am here") && root.textContent.includes("Pause"),
        overlayHasRecordingControl: !!root?.querySelector('[aria-label*="record" i], [data-testid*="record" i]') || !!root?.textContent.includes("Start"),
        overlayIsActualViewer: root?.dataset.testid === "walkthrough-viewer" });
      const session = new Session(); fixture.sessions.push(session);
      if (fixture.deferNextRequest) {
        fixture.deferNextRequest = false;
        return new Promise(resolve => fixture.pendingGrants.push(() => resolve(session)));
      }
      return Promise.resolve(session);
    },
  } });
  window.XRWebGLLayer = class { constructor() { this.framebuffer = null; } };
  const realGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    if (kind !== "webgl" && kind !== "experimental-webgl") return realGetContext.call(this, kind, ...args);
    return { makeXRCompatible: async () => {}, FRAMEBUFFER: 36160, COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256,
      bindFramebuffer() {}, clearColor() {}, clear() { fixture.clearedFrames++; },
      getExtension(name) { return name === "WEBGL_lose_context" ? { loseContext() { fixture.lostContexts++; } } : null; } };
  };
}

async function openFixture(browser, viewport, syntheticXR, archiveProbe = false) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  // This harness qualifies the Blob/gzip download path, not a native file-picker dialog.
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
  if (archiveProbe) await page.addInitScript(() => {
    const probe = window.__walkthuArchiveProbe = { archiveOpens: 0 };
    const original = indexedDB.open;
    Object.defineProperty(indexedDB, "open", { configurable: true, value: function(...args) {
      if (args[0] === "walkthu-indoor-archive-v1") probe.archiveOpens++;
      return Reflect.apply(original, this, args);
    } });
  });
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); fs.appendFileSync(path.join(output, "page-errors.log"), error.stack + "\n"); });
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/api/walkthroughs/synthetic-page-link-host/annotations?**", route => route.fulfill({ json: { annotations: [] } }));
  if (syntheticXR) await page.addInitScript(installSyntheticXR);
  else await page.addInitScript(() => { Object.defineProperty(navigator, "xr", { configurable: true, value: undefined }); });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await readyFixturePage(page);
  return { context, page, errors };
}

async function readyFixturePage(page) {
  await page.locator('[data-page-key="fixture-pdf:0"] canvas').first().waitFor({ timeout: 120000 });
  await page.waitForFunction(() => {
    const page = document.querySelector('[data-page-key="fixture-pdf:0"]');
    return Number(page?.dataset.pageSourceWidth) > 0 && Number(page?.dataset.pageSourceHeight) > 0;
  });
  const needsFit = await page.locator('[data-page-key="fixture-pdf:0"]').evaluate(node => {
    const page = node.getBoundingClientRect();
    const viewport = document.querySelector('[data-testid="viewer-viewport"]').getBoundingClientRect();
    return page.left < viewport.left || page.right > viewport.right;
  });
  if (needsFit) {
    await page.getByRole("button", { name: "Edit page number", exact: true }).click();
    await page.getByRole("textbox", { name: "Page number", exact: true }).fill("1");
    await page.getByRole("textbox", { name: "Page number", exact: true }).press("Enter");
    // Existing Fit Page means 100% in this viewer. Exercise real zoom controls to fit a narrow display.
    for (let clicks = 0; clicks < 12; clicks++) {
      const geometry = await page.locator('[data-page-key="fixture-pdf:0"]').evaluate(node => {
        const source = node.getBoundingClientRect();
        const viewport = document.querySelector('[data-testid="viewer-viewport"]').getBoundingClientRect();
        return { width: source.width, fits: source.left >= viewport.left - 1 && source.right <= viewport.right + 1 };
      });
      if (geometry.fits) break;
      await page.getByRole("button", { name: "Zoom out", exact: true }).click();
      await page.waitForFunction(before => document.querySelector('[data-page-key="fixture-pdf:0"]').getBoundingClientRect().width < before - 1,
        geometry.width);
    }
  }
  await page.getByRole("button", { name: /^Location/ }).click();
  await page.getByRole("button", { name: "I am here", exact: true }).waitFor();
}

async function feedPose(page, x) {
  const target = await page.evaluate(x => {
    window.__walkthuSyntheticXR.pose = { x, y: 1.7, z: 0 };
    return window.__walkthuSyntheticXR.frames + 3;
  }, x);
  await page.waitForFunction(target => window.__walkthuSyntheticXR.frames >= target, target);
}

async function assertLocationCardFits(page) {
  const card = await page.locator('section[aria-label="Indoor location"]').boundingBox();
  const viewport = await page.getByTestId("viewer-viewport").boundingBox();
  assert(card && viewport && card.x >= viewport.x - 1 && card.y >= viewport.y - 1 &&
    card.x + card.width <= viewport.x + viewport.width + 1 && card.y + card.height <= viewport.y + viewport.height + 1,
  `Location card must fit inside actual plan viewport: ${JSON.stringify({ card, viewport })}`);
  return card;
}

async function confirmOnPdf(page, xPct, yPct = 0.7, physicalLevelId) {
  await assertLocationCardFits(page);
  await page.getByRole("button", { name: "I am here", exact: true }).click();
  await page.getByTestId("physical-location-picker").waitFor();
  if (physicalLevelId) await page.getByRole("combobox", { name: "Physical level", exact: true }).selectOption(physicalLevelId);
  const selectionCard = await assertLocationCardFits(page);
  const source = await page.locator('[data-page-key="fixture-pdf:0"]').evaluate(node => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height,
      sourceWidth: Number(node.dataset.pageSourceWidth), sourceHeight: Number(node.dataset.pageSourceHeight) };
  });
  assert(source.sourceWidth > 0 && source.sourceHeight > 0, "Must use rendered PDF source dimensions");
  const point = { x: source.left + source.width * xPct, y: source.top + source.height * yPct };
  const viewport = await page.getByTestId("viewer-viewport").boundingBox();
  assert(point.x >= viewport.x && point.x <= viewport.x + viewport.width && point.y >= viewport.y && point.y <= viewport.y + viewport.height,
    "Synthetic physical fix point must be visible inside actual viewer viewport");
  assert(!(point.x >= selectionCard.x && point.x <= selectionCard.x + selectionCard.width &&
    point.y >= selectionCard.y && point.y <= selectionCard.y + selectionCard.height),
  "Compact location selection card must not cover the chosen PDF point");
  await page.mouse.click(point.x, point.y);
  await page.getByTestId("physical-location-picker").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "I am here", exact: true }).waitFor();
  await assertLocationCardFits(page);
  return { sourceWidth: source.sourceWidth, sourceHeight: source.sourceHeight, xPct, yPct };
}

async function downloadJournal(page, name, options) {
  const [download] = await Promise.all([page.waitForEvent("download"),
    page.getByRole("button", { name: "Save local session", exact: true }).click()]);
  const filename = path.join(output, `${name}.json`);
  await download.saveAs(filename);
  const journal = readArchiveJournal(filename, options);
  assert.equal(journal.archiveCompatibility.format, "archive-ndjson", "Actual scoped archive export must execute; a tail fallback is partial");
  return journal;
}

function journalEvents(journal) {
  assert(Array.isArray(journal.events), "Journal must contain explicit raw events");
  return journal.events.map(value => value.event || value);
}

async function metricScenario(browser, viewport) {
  const { context, page, errors } = await openFixture(browser, viewport, true);
  try {
    console.log(`Synthetic XR ${viewport.width}: actual viewer ready`);
    await page.getByRole("button", { name: "Camera motion", exact: true }).click();
    await page.getByText("Camera motion connected.", { exact: true }).waitFor({ timeout: 15000 });
    const setup = await page.evaluate(() => ({ requests: window.__walkthuSyntheticXR.requests,
      referenceType: window.__walkthuSyntheticXR.referenceType, layerWasSet: window.__walkthuSyntheticXR.layerWasSet }));
    assert.equal(setup.requests.length, 1);
    assert.equal(setup.requests[0].mode, "immersive-ar");
    assert.deepEqual(setup.requests[0].requiredFeatures, ["local-floor"]);
    assert.deepEqual(setup.requests[0].optionalFeatures, ["dom-overlay"]);
    assert(setup.requests[0].overlayIsActualViewer && setup.requests[0].overlayHasLocationControls && setup.requests[0].overlayHasRecordingControl,
      "Actual DOM overlay must retain location and recording controls");
    assert.equal(setup.referenceType, "local-floor"); assert(setup.layerWasSet);
    console.log(`Synthetic XR ${viewport.width}: actual provider session started`);
    await feedPose(page, 0);
    await page.getByText("Confirm where you are to align camera motion.", { exact: true }).waitFor();
    const fix1 = await confirmOnPdf(page, 0.2);
    await page.getByText("Move, then confirm a second position on the same page.", { exact: true }).waitFor();
    await feedPose(page, 1);
    const fix2 = await confirmOnPdf(page, 0.4);
    await feedPose(page, 2);
    const marker = page.getByLabel("Experimental estimated location", { exact: true });
    await marker.waitFor({ timeout: 15000 });
    await page.waitForFunction(() => {
      const marker = document.querySelector('[aria-label="Experimental estimated location"]')?.getBoundingClientRect();
      const source = document.querySelector('[data-page-key="fixture-pdf:0"]')?.getBoundingClientRect();
      return marker && source && Math.abs((marker.left + marker.width / 2 - source.left) / source.width - 0.6) < 0.015 &&
        Math.abs((marker.top + marker.height / 2 - source.top) / source.height - 0.7) < 0.015;
    }, null, { timeout: 10000 });
    await page.getByText("Source timing unavailable; receipt age only.", { exact: true }).waitFor();
    await assertLocationCardFits(page);
    const estimate = await marker.evaluate(node => {
      const marker = node.getBoundingClientRect();
      const source = document.querySelector('[data-page-key="fixture-pdf:0"]').getBoundingClientRect();
      return { xPct: (marker.left + marker.width / 2 - source.left) / source.width,
        yPct: (marker.top + marker.height / 2 - source.top) / source.height };
    });
    assert(Math.abs(estimate.xPct - 0.6) < 0.015 && Math.abs(estimate.yPct - 0.7) < 0.015,
      `Two synthetic metre/plan ties should project third pose at .6/.7, got ${JSON.stringify(estimate)}`);
    console.log(`Synthetic XR ${viewport.width}: actual PDF fix/pose projection passed`);
    const before = await downloadJournal(page, `synthetic-before-links-${viewport.width}`);
    const beforeEvents = journalEvents(before);
    assert.equal(beforeEvents.filter(event => event.kind === "confirm-location").length, 2);
    const poseEvents = beforeEvents.filter(event => event.kind === "provider-pose" && event.pose.tracking === "tracking");
    assert(poseEvents.length > 0 && poseEvents.every(event => event.clock.semantics === "receipt-only" && event.clock.mappedSessionMs === null),
      "Missing exposed prediction must remain explicitly receipt-only");
    assert.equal(before.snapshot.localPose.timeBasis, "receipt-only");
    assert.equal(before.snapshot.uncertainty, "unknown");
    assert.equal(before.snapshot.state, "estimated");
    await page.screenshot({ path: path.join(output, `synthetic-estimated-${viewport.width}.png`) });
    let currentConfirmedFix = before.snapshot.lastConfirmedFix;
    let confirmedFixCount = 2;
    for (const fault of ["unknown-emulation", "known-emulation", "unknown-visibility"]) {
      await page.evaluate(fault => {
        const fixture = window.__walkthuSyntheticXR;
        if (fault === "unknown-emulation") fixture.emulatedPosition = undefined;
        else if (fault === "known-emulation") fixture.emulatedPosition = true;
        else { const session = fixture.sessions.at(-1); session.visibilityState = undefined;
          session.dispatchEvent(new Event("visibilitychange")); }
      }, fault);
      await marker.waitFor({ state: "detached" });
      const invalidated = await downloadJournal(page, `synthetic-${fault}-${viewport.width}`);
      assert.equal(invalidated.snapshot.localPose, null);
      assert.equal(invalidated.snapshot.pageEstimate, null);
      assert.deepEqual(invalidated.snapshot.lastConfirmedFix, currentConfirmedFix);
      const loss = journalEvents(invalidated).filter(event => event.kind === "provider-pose" && event.pose.tracking === "lost").at(-1);
      assert(loss, "Unknown or emulated frames must retire the previous tracked location");
      assert.equal(loss.clock.semantics, "receipt-only"); assert.equal(loss.clock.value, null);
      assert.equal(loss.clock.mappedSessionMs, null); assert.equal(loss.clock.mappingErrorMs, null);
      await page.evaluate(() => { const fixture = window.__walkthuSyntheticXR;
        fixture.emulatedPosition = false; fixture.sessions.at(-1).visibilityState = "visible"; });
      await feedPose(page, 2);
      const fresh = await downloadJournal(page, `synthetic-fresh-${fault}-${viewport.width}`);
      assert(fresh.snapshot.localPose, "Fresh valid frames can restore only the local source pose");
      assert.equal(fresh.snapshot.pageEstimate, null, "A retired map registration must not be silently reused");
      assert.equal(await marker.count(), 0);
      await feedPose(page, 0); await confirmOnPdf(page, 0.2);
      await feedPose(page, 1); await confirmOnPdf(page, 0.4);
      await feedPose(page, 2); await marker.waitFor({ timeout: 10000 });
      const restored = await downloadJournal(page, `synthetic-reregistered-${fault}-${viewport.width}`);
      confirmedFixCount += 2;
      assert.equal(journalEvents(restored).filter(event => event.kind === "confirm-location").length, confirmedFixCount);
      assert(restored.snapshot.pageEstimate);
      currentConfirmedFix = restored.snapshot.lastConfirmedFix;
    }

    await page.getByRole("button", { name: "Link pages", exact: true }).click();
    const overlay = page.getByTestId("viewer-page-link-overlay");
    await overlay.locator('.plh-preview[data-preview-state="ready"]').first().waitFor();
    await page.getByRole("button", { name: "Connect page right", exact: true }).click();
    await page.getByRole("button", { name: /^Page 3,/ }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Add pending connection", exact: true }).click();
    await page.getByRole("button", { name: "Manage right connection to Page 3", exact: true }).click();
    await page.getByRole("button", { name: "Open Page 3", exact: true }).click();
    await page.getByRole("button", { name: "Manage left connection to Page 1", exact: true }).waitFor();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const after = await downloadJournal(page, `synthetic-after-links-${viewport.width}`);
    const afterEvents = journalEvents(after);
    assert.equal(afterEvents.filter(event => event.kind === "confirm-location").length, confirmedFixCount);
    assert.deepEqual(after.snapshot.lastConfirmedFix, currentConfirmedFix,
      "Page-link creation and browsing must never create or rewrite a physical fix");
    await page.evaluate(() => {
      const session = window.__walkthuSyntheticXR.sessions.at(-1);
      session.visibilityState = "hidden"; session.dispatchEvent(new Event("visibilitychange"));
    });
    await marker.waitFor({ state: "detached" });
    const hidden = await downloadJournal(page, `synthetic-hidden-${viewport.width}`);
    assert.equal(hidden.snapshot.localPose, null);
    assert.equal(journalEvents(hidden).filter(event => event.kind === "provider-pose").at(-1).pose.tracking, "lost");
    assert.equal(hidden.snapshot.pageEstimate, null);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.waitForFunction(() => window.__walkthuSyntheticXR.ended === 1 && window.__walkthuSyntheticXR.lostContexts === 1);
    await page.getByRole("button", { name: "Resume", exact: true }).waitFor();
    assert.deepEqual(errors, []);
    return { viewport, evidenceTier: "synthetic-browser-XR-hardware-actual-viewer-and-provider",
      physicalAccuracyQualified: false, setup, fix1, fix2, estimate,
      receiptOnlyUnknownTiming: true, pageBrowsingPreservedPhysicalFix: true,
      locationCardContained: true, compactSelectionUncovered: true,
      unknownAndEmulatedPoseRetired: true, unknownVisibilityRetired: true, freshPoseRequiredForRecovery: true, retiredRegistrationRequiresExplicitFixes: true, confirmedFixCount,
      hiddenPoseLost: true, stopCleanedSessionAndGL: true, pageErrors: errors };
  } catch (error) {
    await page.screenshot({ path: path.join(output, `failure-${viewport.width}.png`) }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

async function cancelledStartScenario(browser) {
  const viewport = { width: 390, height: 844 };
  const { context, page, errors } = await openFixture(browser, viewport, true);
  try {
    await page.evaluate(() => { window.__walkthuSyntheticXR.deferNextRequest = true; });
    await page.getByRole("button", { name: "Camera motion", exact: true }).click();
    const starting = page.getByRole("button", { name: "Starting…", exact: true });
    await starting.waitFor();
    assert(await starting.isDisabled(), "Pending platform request must show starting");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    const camera = page.getByRole("button", { name: "Camera motion", exact: true });
    await camera.waitFor();
    await page.waitForFunction(() => Array.from(document.querySelectorAll("button"))
      .some(button => button.textContent === "Camera motion" && !button.disabled));
    await camera.click();
    await page.getByText("Camera motion connected.", { exact: true }).waitFor();
    await page.waitForFunction(() => window.__walkthuSyntheticXR.frames > 2);
    const before = await page.evaluate(() => {
      const f = window.__walkthuSyntheticXR;
      return { requests: f.requests.length, pendingGrants: f.pendingGrants.length,
        frames: f.frames, oldClosed: f.sessions[0].closed, newClosed: f.sessions[1].closed };
    });
    assert.equal(before.requests, 2); assert.equal(before.pendingGrants, 1);
    assert.equal(before.oldClosed, false); assert.equal(before.newClosed, false);
    // Resolve the old native request only AFTER the actual panel has restarted.
    await page.evaluate(() => window.__walkthuSyntheticXR.pendingGrants.shift()());
    await page.waitForFunction(frames => {
      const f = window.__walkthuSyntheticXR;
      return f.sessions[0].closed && !f.sessions[1].closed && f.frames > frames;
    }, before.frames);
    const journal = await downloadJournal(page, "cancelled-start-restarted");
    const events = journalEvents(journal);
    const poses = events.filter(event => event.kind === "provider-pose");
    assert(poses.length > 0 && poses.every(event => event.webXR.sessionSequence === 2),
      "Only the new session may publish poses");
    assert.equal(events.filter(event => event.kind === "confirm-location").length, 0);
    assert.equal(journal.snapshot.pageEstimate, null);
    assert.equal(journal.snapshot.registrationProgress, "needs-first-fix");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.waitForFunction(() => window.__walkthuSyntheticXR.sessions.every(session => session.closed));
    const cleanup = await page.evaluate(() => ({
      endCalls: window.__walkthuSyntheticXR.sessions.map(session => session.endCalls),
      pendingGrants: window.__walkthuSyntheticXR.pendingGrants.length,
    }));
    assert.deepEqual(cleanup.endCalls, [1, 1]); assert.equal(cleanup.pendingGrants, 0);
    assert.deepEqual(errors, []);
    return { viewport, actualPanelRestartedBeforeOldGrant: true, oldGrantCannotPublishOrEndNewSession: true,
      bothSessionsEndedExactlyOnce: true, requests: before.requests, poseEvents: poses.length,
      noPhysicalFixOrPageEstimateInvented: true, pageErrors: errors };
  } catch (error) {
    await page.screenshot({ path: path.join(output, "failure-cancelled-start.png") }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

async function unsupportedScenario(browser) {
  const viewport = { width: 390, height: 844 };
  const { context, page, errors } = await openFixture(browser, viewport, false);
  try {
    await page.getByRole("button", { name: "Camera motion", exact: true }).click();
    await page.getByText("Camera motion is unavailable on this browser.", { exact: true }).waitFor();
    await confirmOnPdf(page, 0.4);
    assert.equal(await page.getByLabel("Experimental estimated location", { exact: true }).count(), 0);
    const journal = await downloadJournal(page, "unsupported-manual-only");
    const events = journalEvents(journal);
    assert.equal(events.filter(event => event.kind === "confirm-location").length, 1);
    assert.equal(events.filter(event => event.kind === "provider-pose").length, 0);
    assert.equal(journal.snapshot.pageEstimate, null);
    assert.equal(journal.snapshot.signalStatus.vio.status, "unsupported");
    assert.deepEqual(errors, []);
    return { viewport, browserXRAbsent: true, manualFixRecorded: true, inventedMarker: false, pageErrors: errors };
  } finally { await context.close(); }
}


async function namedLevelArchiveScenario(browser) {
  const viewport = { width: 390, height: 844 };
  const { context, page, errors } = await openFixture(browser, viewport, false, true);
  try {
    const baseline = await downloadJournal(page, "archive-levels-before");
    assert.equal(journalEvents(baseline).filter(event => event.kind === "confirm-location").length, 0);
    await page.getByRole("button", { name: "Link pages", exact: true }).click();
    const sheet = page.getByRole("combobox", { name: "Sheet level", exact: true });
    await sheet.waitFor(); await page.getByRole("button", { name: "New level", exact: true }).click();
    await page.getByRole("textbox", { name: "New level name", exact: true }).fill("Authored shared level");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Sheet level"]')?.value);
    const levelId = await sheet.inputValue();
    assert(levelId); assert.equal(await sheet.locator("option:checked").textContent(), "Authored shared level");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    async function browsePage(number) {
      await page.getByRole("button", { name: "Edit page number", exact: true }).click();
      await page.getByRole("textbox", { name: "Page number", exact: true }).fill(String(number));
      await page.getByRole("textbox", { name: "Page number", exact: true }).press("Enter");
      await page.waitForFunction(number => document.querySelector('[aria-label="Edit page number"]')?.textContent.trim() === String(number), number);
    }
    await browsePage(3);
    await page.getByRole("button", { name: "Link pages", exact: true }).click();
    await sheet.waitFor(); await sheet.selectOption(levelId);
    await page.waitForFunction(id => {
      const select = document.querySelector('[aria-label="Sheet level"]'); return select?.value === id && !select.disabled;
    }, levelId);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const bound = await downloadJournal(page, "archive-levels-bound-without-physical-fix");
    assert.equal(journalEvents(bound).filter(event => event.kind === "confirm-location").length, 0);
    assert.equal(bound.snapshot.lastConfirmedFix, null); assert.equal(bound.snapshot.pageEstimate, null);
    await browsePage(1);
    await confirmOnPdf(page, 0.2, 0.7, levelId);
    const fixed = await downloadJournal(page, "archive-levels-explicit-fix");
    const fixes = journalEvents(fixed).filter(event => event.kind === "confirm-location");
    assert.equal(fixes.length, 1); assert.equal(fixes[0].physicalFloorId, levelId);
    assert.equal(fixed.snapshot.lastConfirmedFix.physicalFloorId, levelId);
    assert.equal(fixed.snapshot.pageEstimate, null);
    const oldSession = fixed.sessionId, oldThrough = fixed.archiveCompatibility.archiveThrough;
    // Seed only bounded authored metadata in two foreign scopes, never customer traces.
    await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => { const r = indexedDB.open("walkthu-indoor-archive-v1", 1);
        r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      try { await new Promise((resolve, reject) => {
        const tx = db.transaction(["sessions", "budget"], "readwrite"), sessions = tx.objectStore("sessions");
        const rows = [["other-owner", "synthetic-page-link-host"], ["synthetic-owner", "other-walkthrough"]];
        for (const [ownerId, walkthroughId] of rows) {
          const sessionId = `foreign-${ownerId}-${walkthroughId}`;
          sessions.add({ schema: 1, ownerId, walkthroughId, sessionId, writer: "authored-foreign-writer", createdAtReceiptUnixMs: 0,
            updatedAtReceiptUnixMs: 0, chunks: 0, lastSequence: 0, rawRecords: 0, gapAttempts: 0, bytes: 0, footer: "open" },
          JSON.stringify([ownerId, walkthroughId, sessionId]));
        }
        const request = tx.objectStore("budget").get("origin"); request.onsuccess = () => {
          tx.objectStore("budget").put({ ...request.result, sessions: request.result.sessions + rows.length }, "origin"); };
        tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error);
      }); } finally { db.close(); }
    });
    await page.reload({ waitUntil: "domcontentloaded" }); await readyFixturePage(page);
    const choice = page.getByRole("combobox", { name: "Local recording", exact: true }); await choice.waitFor();
    const choices = await choice.locator("option").evaluateAll(nodes => nodes.map(node => node.value));
    assert.deepEqual(choices.filter(Boolean), [oldSession], "Actual metadata list must exclude foreign owner and walkthrough scopes");
    const fresh = await downloadJournal(page, "archive-levels-after-reload-fresh");
    assert.notEqual(fresh.sessionId, oldSession); assert.equal(fresh.snapshot.lastConfirmedFix, null);
    assert.equal(fresh.snapshot.localPose, null); assert.equal(fresh.snapshot.pageEstimate, null);
    await choice.selectOption(oldSession);
    const historical = await downloadJournal(page, "archive-levels-saved-prefix", { requireDiagnostic: false });
    assert.equal(historical.sessionId, oldSession); assert.equal(historical.snapshot, null);
    assert.equal(historical.archiveCompatibility.diagnosticThrough, null);
    assert(historical.archiveCompatibility.archiveThrough >= oldThrough);
    assert.deepEqual(historical.events.slice(0, fixed.events.length), fixed.events);
    assert.equal(historical.archiveFooter.wholeSessionComplete, false);
    await choice.selectOption("");
    await page.getByRole("button", { name: "Link pages", exact: true }).click();
    await sheet.waitFor();
    await page.waitForFunction(id => document.querySelector('[aria-label="Sheet level"]')?.value === id, levelId);
    assert.equal(await sheet.inputValue(), levelId);
    assert.equal(await sheet.locator("option:checked").textContent(), "Authored shared level");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await browsePage(3); await page.getByRole("button", { name: "Link pages", exact: true }).click();
    await sheet.waitFor();
    await page.waitForFunction(id => document.querySelector('[aria-label="Sheet level"]')?.value === id, levelId);
    assert.equal(await sheet.inputValue(), levelId);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const opens = await page.evaluate(() => window.__walkthuArchiveProbe.archiveOpens);
    await page.getByRole("button", { name: "Toggle readonly fixture", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('section[aria-label="Indoor location"]'));
    assert.equal(await page.getByRole("button", { name: "Save local session", exact: true }).count(), 0);
    // Wait for a visible readonly viewer update, not a wall-clock sensor delay.
    await page.getByTestId("walkthrough-viewer").waitFor();
    assert.equal(await page.evaluate(() => window.__walkthuArchiveProbe.archiveOpens), opens,
      "Read-only actual viewer must not open an archive");
    assert.deepEqual(errors, []);
    return { viewport, namedLevelCreatedAndReusedOnTwoSheets: true, bindingAndBrowsingInventedNoPhysicalFix: true,
      explicitSelectedLevelFixRequired: true, catalogAndBindingsRetainedAfterReload: true,
      freshEngineAfterReload: true, actualIndexedDBSavedPrefixExported: true, savedSnapshotNotInvented: true,
      foreignOwnerAndWalkthroughMetadataExcluded: true, readOnlyArchiveOpenDenied: true,
      historicalRawRecords: historical.events.length, historicalGapAttempts: historical.archiveFooter.gapAttempts, pageErrors: errors };
  } catch (error) { await page.screenshot({ path: path.join(output, "failure-levels-archive.png") }).catch(() => {}); throw error; }
  finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const results = [];
    for (const viewport of [{ width: 1504, height: 1046 }, { width: 390, height: 844 }]) {
      results.push(await metricScenario(browser, viewport));
      fs.writeFileSync(path.join(output, "progress.json"), JSON.stringify(results, null, 2) + "\n");
    }
    const cancelledStart = await cancelledStartScenario(browser);
    const unsupported = await unsupportedScenario(browser);
    const levelsAndArchive = await namedLevelArchiveScenario(browser);
    const result = { url, browserVersion: browser.version(), scriptSha256: crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex"),
      evidenceLimits: ["All XR hardware and motion are synthetic", "Actual app viewer, PDF rendering, provider and engine execute",
        "No physical accuracy, phone compatibility, camera permission, drift or real sensor timing qualification"], results, cancelledStart, unsupported, levelsAndArchive };
    fs.writeFileSync(path.join(output, "results.json"), JSON.stringify(result, null, 2) + "\n");
    console.log(JSON.stringify({ passed: results.length + 3, output }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); fs.writeFileSync(path.join(output, "failure.txt"), String(error.stack || error) + "\n"); process.exitCode = 1; });
