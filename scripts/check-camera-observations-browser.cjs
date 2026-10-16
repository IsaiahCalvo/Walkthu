/* Actual viewer + video/Canvas/rVFC/JSfeat and authored browser DeviceMotion events. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { readArchiveJournal } = require("./session-archive-browser-reader.cjs");
const { chromium } = require(process.env.WALKTHU_PLAYWRIGHT_MODULE || "/workspace/Survey/node_modules/playwright");
const output = path.resolve(process.argv[2] || "/tmp/walkthu-camera-observations-browser");
const url = process.env.WALKTHU_INDOOR_RUNTIME_URL || "http://localhost:3031/dev/indoor-page-links/host";
assert(!fs.existsSync(output) || fs.readdirSync(output).length === 0,
  "Use a fresh output directory so a failed attempt cannot leave an older success receipt");
fs.mkdirSync(output, { recursive: true });

function installAuthoredCamera() {
  // Blob/gzip export is the tested capability; native file dialogs are outside this harness.
  Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
  Object.defineProperty(navigator, "xr", { configurable: true, value: undefined });
  const fixture = window.__walkthuAuthoredCamera = { requests: [], permissionRequests: 0, filteredNativeMotionCallbacks: 0, admission: [], stopCalls: 0, frames: 0, track: null };
  // Chromium can deliver trusted empty motion callbacks even in headless mode.
  // This authored-input fixture isolates those callbacks before the real source's
  // listener. The application itself retains these empty native callbacks as unknown.
  window.addEventListener("devicemotion", event => {
    if (event.isTrusted) { fixture.filteredNativeMotionCallbacks++; event.stopImmediatePropagation(); }
  }, true);
  Object.defineProperty(window, "DeviceMotionEvent", { configurable: true, value: class {
    static requestPermission() {
      fixture.permissionRequests++; fixture.admission.push("motion-permission");
      return Promise.resolve("granted");
    }
  } });
  fixture.emitMotion = sample => {
    const event = new Event("devicemotion");
    for (const [key, value] of Object.entries(sample)) Object.defineProperty(event, key, { value });
    window.dispatchEvent(event);
  };
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async constraints => {
    fixture.requests.push(constraints); fixture.admission.push("camera-request");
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
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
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
    assert.equal(await page.evaluate(() => window.__walkthuAuthoredCamera.permissionRequests), 0,
      "Motion permission must not run before the explicit camera + motion click");
    await page.getByRole("button", { name: "Check camera + motion", exact: true }).click();
    await page.getByText(/\d+ image points tracked\. Position remains unavailable\./).waitFor({ timeout: 30000 });
    await page.evaluate(() => {
      const fixture = window.__walkthuAuthoredCamera;
      const sample = { acceleration: { x: 1.25, y: -2.5, z: 3.75 },
        accelerationIncludingGravity: { x: 4.25, y: 5.5, z: 9.81 },
        rotationRate: { alpha: 11, beta: -22, gamma: 33 }, interval: 20, timeStamp: 1000 };
      fixture.emitMotion(sample);
      fixture.emitMotion({ ...sample, timeStamp: 1020, rotationRate: null });
      fixture.emitMotion({ ...sample, timeStamp: 1040, interval: -1,
        acceleration: { x: NaN, y: -2.5, z: 3.75 } });
      fixture.emitMotion({ ...sample, timeStamp: 900 });
      fixture.emitMotion({ ...sample, timeStamp: 920 });
    });
    await page.getByText("Motion readings received.", { exact: true }).waitFor();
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
    await page.evaluate(() => window.__walkthuAuthoredCamera.emitMotion({ timeStamp: 999999,
      acceleration: { x: 999, y: 999, z: 999 } }));
    const [download] = await Promise.all([page.waitForEvent("download"),
      page.getByRole("button", { name: "Save local session", exact: true }).click()]);
    const localJournal = path.join(output, `authored-camera-${viewport.width}.json`);
    await download.saveAs(localJournal);
    const journal = readArchiveJournal(localJournal);
    assert.equal(journal.archiveCompatibility.format, "archive-ndjson", "Actual scoped archive export must execute; a tail fallback is partial");
    const motion = journal.events.map(record => record.event).filter(event => event.motionObservation);
    const samples = motion.filter(event => event.motionObservation.sample !== null);
    assert.equal(samples.length, 10, "Five authored callbacks must produce two owned signal records each; paused callbacks must be detached");
    for (const signal of ["acceleration", "gyroscope"]) {
      const events = samples.filter(event => event.signal === signal);
      assert.equal(events.length, 5);
      assert.deepEqual(events.map(event => event.motionObservation.sample.timestampOrder),
        ["first", "increasing", "increasing", "rollback", "first"]);
      assert.notEqual(events[2].motionObservation.epoch, events[3].motionObservation.epoch);
      assert.equal(events[3].motionObservation.epoch, events[4].motionObservation.epoch);
      const first = events[0].motionObservation.sample;
      assert.deepEqual(first.acceleration, { x: 1.25, y: -2.5, z: 3.75 });
      assert.deepEqual(first.accelerationIncludingGravity, { x: 4.25, y: 5.5, z: 9.81 });
      assert.deepEqual(first.rotationRate, { alpha: 11, beta: -22, gamma: 33 });
      assert.equal(first.eventTimeStamp, 1000); assert.equal(first.interval, 20);
      assert.deepEqual(first.units, { acceleration: "m/s2", accelerationIncludingGravity: "m/s2",
        rotationRate: "deg/s", interval: "ms", eventTimeStamp: "ms" });
      assert.equal(events[1].motionObservation.sample.rotationRate.alpha, null);
      assert(events[1].motionObservation.sample.unavailableFields.includes("rotationRate.alpha"));
      assert.equal(events[2].motionObservation.sample.interval, -1);
      assert.equal(events[2].motionObservation.sample.acceleration.x, null);
      assert(events[2].motionObservation.sample.invalidFields.includes("acceleration.x"));
      assert(events[2].motionObservation.sample.invalidFields.includes("interval"));
    }
    for (const event of samples) {
      const observation = event.motionObservation;
      assert.equal(event.clock.semantics, "receipt-only");
      assert.equal(event.clock.mappedSessionMs, null); assert.equal(event.clock.mappingErrorMs, null);
      assert.equal(observation.sourceEventClock.domain, "unknown");
      assert.equal(observation.sourceEventClock.semantics, "event-timestamp-not-qualified-acquisition");
      assert.equal(observation.sourceEventClock.value, observation.sample.eventTimeStamp);
      assert.equal(observation.acquisitionQualified, false);
      for (const key of ["pairedNativeImuSample", "cameraClockMapping", "cameraImuExtrinsics", "backendInput",
        "backendConsumedWatermark", "metricPose", "walkingHeadingRad", "physicalFloor"]) assert.equal(observation[key], null);
    }
    assert.equal(samples.find(event => event.signal === "gyroscope" && event.motionObservation.callbackSequence === 2).status, "unknown");
    assert.equal(samples.find(event => event.signal === "acceleration" && event.motionObservation.callbackSequence === 3).status, "failed");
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
      filteredNativeMotionCallbacks: window.__walkthuAuthoredCamera.filteredNativeMotionCallbacks,
      permissionRequests: window.__walkthuAuthoredCamera.permissionRequests, admission: window.__walkthuAuthoredCamera.admission,
      stopCalls: window.__walkthuAuthoredCamera.stopCalls, generatedFrames: window.__walkthuAuthoredCamera.frames }));
    assert.equal(source.requests.length, 1); assert.equal(source.requests[0].audio, false);
    assert.equal(source.permissionRequests, 1);
    assert.deepEqual(source.admission, ["motion-permission", "camera-request"]);
    await page.screenshot({ path: path.join(output, `camera-check-${viewport.width}.png`) });
    assert.deepEqual(errors, []);
    return { viewport, evidenceTier: "authored-canvas-stream-actual-browser-video-readback-and-jsfeat",
      physicalAccuracyQualified: false, source, motionEvidenceTier: "authored-DeviceMotion-events-real-browser-source-engine-journal",
      motionSamples: 5, motionSignalRecords: samples.length, rawMotionUnitsAndClockUnknownsChecked: true,
      motionMissingInvalidRollbackAndPauseChecked: true, motionPermissionOnlyOnExplicitClick: true,
      observedFeatureFrames: observations.length,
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
      evidenceLimits: ["Canvas-generated synthetic camera and authored DeviceMotion events; no hardware permission or physical phone qualification",
        "Actual viewer, browser video, Canvas readback, frame callbacks, JSfeat, browser motion source, engine and local journal execute",
        "Harness filters unsolicited trusted headless motion callbacks; only authored motion dispatch reaches this case. Application source is unchanged",
        "Pixel correspondences are not odometry, walking direction or position"], results }, null, 2) + "\n");
    console.log(JSON.stringify({ passed: results.length, output }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); fs.writeFileSync(path.join(output, "failure.txt"), String(error.stack || error) + "\n"); process.exitCode = 1; });
