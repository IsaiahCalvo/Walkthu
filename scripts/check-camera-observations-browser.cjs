/* Actual viewer + video/Canvas/rVFC + JSfeat. The camera source is authored Canvas imagery. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { chromium } = require(process.env.WALKTHU_PLAYWRIGHT_MODULE || "/workspace/Survey/node_modules/playwright");
const output = path.resolve(process.argv[2] || "/tmp/walkthu-camera-observations-browser");
const url = process.env.WALKTHU_INDOOR_RUNTIME_URL || "http://localhost:3031/dev/indoor-page-links/host";
fs.mkdirSync(output, { recursive: true });

function installAuthoredCamera() {
  Object.defineProperty(navigator, "xr", { configurable: true, value: undefined });
  const fixture = window.__walkthuAuthoredCamera = { requests: [], stopCalls: 0, frames: 0, track: null };
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async constraints => {
    fixture.requests.push(constraints);
    const canvas = document.createElement("canvas"); canvas.width = 160; canvas.height = 120;
    const context = canvas.getContext("2d");
    const image = context.createImageData(160, 120);
    function draw() {
      const dx = Math.floor(fixture.frames / 2) % 8, dy = Math.floor(fixture.frames / 3) % 6;
      for (let y = 0; y < 120; y++) for (let x = 0; x < 160; x++) {
        const sx = x - dx, sy = y - dy;
        const value = sx < 0 || sy < 0 ? 0 :
          ((Math.floor(sx / 5) * 73856093 ^ Math.floor(sy / 5) * 19349663) >>> 0) % 220 + 15;
        image.data.set([value, value, value, 255], (y * 160 + x) * 4);
      }
      context.putImageData(image, 0, 0); fixture.frames++;
    }
    draw();
    const stream = canvas.captureStream(15), track = stream.getVideoTracks()[0];
    fixture.track = track;
    const nativeStop = track.stop.bind(track);
    track.stop = () => { fixture.stopCalls++; nativeStop(); };
    fixture.timer = setInterval(draw, 67);
    return stream;
  } });
}

async function scenario(browser, viewport) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/walkthroughs/synthetic-page-link-host/annotations?**", route => route.fulfill({ json: { annotations: [] } }));
  await page.addInitScript(installAuthoredCamera);
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.locator('[data-page-key="fixture-pdf:0"] canvas').first().waitFor({ timeout: 120000 });
    await page.getByRole("button", { name: /^Location/ }).click();
    assert.equal(await page.evaluate(() => window.__walkthuAuthoredCamera.requests.length), 0);
    await page.getByRole("button", { name: "Camera motion", exact: true }).click();
    await page.getByText("Camera motion is unavailable on this browser.", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__walkthuAuthoredCamera.requests.length), 0,
      "Unsupported XR must not silently acquire video");
    await page.getByRole("button", { name: "Check camera observations", exact: true }).click();
    await page.getByText(/\d+ image points tracked\. Position remains unavailable\./).waitFor({ timeout: 30000 });
    assert.equal(await page.getByLabel("Experimental estimated location", { exact: true }).count(), 0);
    const card = await page.locator('section[aria-label="Indoor location"]').boundingBox();
    const viewer = await page.getByTestId("viewer-viewport").boundingBox();
    assert(card && viewer && card.x >= viewer.x - 1 && card.y >= viewer.y - 1 &&
      card.x + card.width <= viewer.x + viewer.width + 1 && card.y + card.height <= viewer.y + viewer.height + 1,
    "Camera controls must fit the actual viewer");
    const unobscured = await page.locator('section[aria-label="Indoor location"]').evaluate(node => {
      const r = node.getBoundingClientRect();
      return [0.25, 0.5, 0.75].every(y => node.contains(document.elementFromPoint(r.right - 12, r.top + r.height * y)));
    });
    assert(unobscured, "Floating viewer tools must not cover the expanded location controls");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.waitForFunction(() => window.__walkthuAuthoredCamera.stopCalls === 1 && window.__walkthuAuthoredCamera.track.readyState === "ended");
    const [download] = await Promise.all([page.waitForEvent("download"),
      page.getByRole("button", { name: "Save local session", exact: true }).click()]);
    const localJournal = path.join(output, `authored-camera-${viewport.width}.json`);
    await download.saveAs(localJournal);
    const journal = JSON.parse(fs.readFileSync(localJournal, "utf8"));
    const camera = journal.events.map(record => record.event).filter(event => event.signal === "camera");
    const observations = camera.filter(event => event.cameraObservation.features !== null);
    const tracked = observations.filter(event => event.cameraObservation.features.state === "tracked");
    assert(tracked.length > 0, "Actual browser camera frames must reach actual JSfeat tracking");
    const identified = observations.filter(event => event.cameraObservation.featureObservations?.state === "observed");
    assert(identified.length > 0, "Actual viewer journal must contain current feature identities");
    assert.equal(journal.snapshot.localPose, null); assert.equal(journal.snapshot.pageEstimate, null);
    assert.equal(journal.events.filter(record => record.event.kind === "provider-pose").length, 0);
    for (const event of observations) {
      const features = event.cameraObservation.features;
      const current = event.cameraObservation.featureObservations;
      assert(current, "Every frontend result must reach its identity adapter");
      assert.equal(current.protocol, "visual-feature-observations-v1");
      assert.equal(current.inputReadAttempt, features.readAttempt);
      assert.equal(current.coordinateUnit, "pixels");
      assert.equal(current.metricPose, null); assert.equal(current.walkingHeadingRad, null);
      assert.equal(current.cameraCalibration, null); assert.equal(current.cameraImuExtrinsics, null);
      assert.equal(event.cameraObservation.backendConsumedObservationWatermark, null);
      assert.equal(event.cameraObservation.vioWorldFrameId, null);
      assert(current.observations.length <= 80);
      assert.equal(new Set(current.observations.map(point => point.featureId)).size, current.observations.length);
      for (const point of current.observations) {
        assert(Number.isSafeInteger(point.featureId) && point.featureId > 0);
        assert(features.tracks.some(track => track.to.x === point.x && track.to.y === point.y),
          "Identity observations must be current frontend pixels, never a previous-frame backfill");
      }
      if (current.state === "observed") {
        assert.equal(current.observationWatermark.inputReadAttempt, features.readAttempt);
        assert.deepEqual(current.observationWatermark.provenance, features.provenance);
      }
      assert.equal(event.cameraObservation.metricPose, null);
      assert.equal(event.cameraObservation.walkingHeadingRad, null);
      assert.equal(event.cameraObservation.features.provenance.nativeFrameId, null);
      assert.equal(event.clock.semantics, "receipt-only");
      assert.equal(event.clock.mappedSessionMs, null); assert.equal(event.clock.mappingErrorMs, null);
      assert(!JSON.stringify(event).includes('"data":'), "Pixel bytes must not be journaled");
    }
    const captureMissing = observations.filter(event => event.cameraObservation.features.provenance.captureClock === null).length;
    const source = await page.evaluate(() => ({ requests: window.__walkthuAuthoredCamera.requests,
      stopCalls: window.__walkthuAuthoredCamera.stopCalls, generatedFrames: window.__walkthuAuthoredCamera.frames }));
    assert.equal(source.requests.length, 1); assert.equal(source.requests[0].audio, false);
    await page.screenshot({ path: path.join(output, `camera-check-${viewport.width}.png`) });
    assert.deepEqual(errors, []);
    return { viewport, evidenceTier: "authored-canvas-stream-actual-browser-video-readback-and-jsfeat",
      physicalAccuracyQualified: false, source, observedFeatureFrames: observations.length,
      trackedFeatureFrames: tracked.length, missingCaptureClockFrames: captureMissing,
      identifiedFeatureFrames: identified.length, currentIdentityProvenanceChecked: true,
      backendConsumptionAndWorldFrameUnknown: true,
      rawPixelsJournaled: false, inventedPose: false, locationCardContained: true, locationControlsUnobscured: true,
      journalSha256: crypto.createHash("sha256").update(fs.readFileSync(localJournal)).digest("hex"), pageErrors: errors };
  } catch (error) {
    await page.screenshot({ path: path.join(output, `failure-camera-${viewport.width}.png`) }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const results = [];
    for (const viewport of [{ width: 1504, height: 1046 }, { width: 390, height: 844 }]) results.push(await scenario(browser, viewport));
    fs.writeFileSync(path.join(output, "results.json"), JSON.stringify({ url, browserVersion: browser.version(),
      scriptSha256: crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex"),
      evidenceLimits: ["Canvas-generated synthetic camera; no hardware permission or physical phone qualification",
        "Actual viewer, browser video, Canvas readback, frame callbacks, JSfeat, engine and local journal execute",
        "Pixel correspondences are not odometry, walking direction or position"], results }, null, 2) + "\n");
    console.log(JSON.stringify({ passed: results.length, output }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); fs.writeFileSync(path.join(output, "failure.txt"), String(error.stack || error) + "\n"); process.exitCode = 1; });
