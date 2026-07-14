import assert from "node:assert/strict";
import test from "node:test";
import {
  assertCoverageComplete,
  drainEventCursor,
  readAllEvents,
  summarizeCoverage,
  summarizeScriptRequests,
  usedCoverageLength,
} from "./client-runtime-probe.mjs";

test("subtracts uncovered nested ranges from executed coverage", () => {
  const entry = {
    functions: [
      {
        ranges: [
          { startOffset: 0, endOffset: 100, count: 1 },
          { startOffset: 20, endOffset: 50, count: 0 },
          { startOffset: 30, endOffset: 40, count: 1 },
        ],
      },
    ],
  };

  assert.equal(usedCoverageLength(entry), 80);
});

test("separates navigation scripts from later interaction requests", () => {
  const events = [
    request("1", "https://app.test/_next/static/a.js", 10),
    finished("1", 1_000),
    request("2", "https://app.test/_next/static/b.js", 10.01),
    finished("2", 2_000),
    request("3", "https://app.test/_next/static/c.js", 10.4),
    finished("3", 3_000),
    request(
      "4",
      "https://app.test/pdf.worker.min.mjs",
      10.5,
      "Other",
    ),
    finished("4", 4_000),
  ];

  const result = summarizeScriptRequests(events, { navigationWindowMs: 25 });

  assert.equal(result.observedTransferredBytes, 10_000);
  assert.equal(result.mainFrameTransferredBytes, 6_000);
  assert.equal(result.observedWorkerTransferredBytes, 4_000);
  assert.equal(result.workerRequestCount, 1);
  assert.equal(result.incompleteWorkerTransferCount, 0);
  assert.equal(result.transferTotalsComplete, true);
  assert.equal(result.navigationObservedTransferredBytes, 3_000);
  assert.equal(result.laterObservedTransferredBytes, 7_000);
  assert.deepEqual(
    result.scripts.map(({ file, atMs, scope }) => ({ file, atMs, scope })),
    [
      { file: "a.js", atMs: 0, scope: "main-frame" },
      { file: "b.js", atMs: 10, scope: "main-frame" },
      { file: "c.js", atMs: 400, scope: "main-frame" },
      { file: "pdf.worker.min.mjs", atMs: 500, scope: "worker" },
    ],
  );
});

test("reports worker transfers missing from the page-target event stream", () => {
  const result = summarizeScriptRequests([
    request(
      "worker-1",
      "https://app.test/pdf.worker.min.mjs",
      10,
      "Other",
    ),
  ]);

  assert.equal(result.workerRequestCount, 1);
  assert.equal(result.observedWorkerTransferredBytes, 0);
  assert.equal(result.incompleteWorkerTransferCount, 1);
  assert.equal(result.transferTotalsComplete, false);
});

test("marks audited request failures as incomplete totals", () => {
  const result = summarizeScriptRequests([
    request("failed-1", "https://app.test/_next/static/failed.js", 10),
    failed("failed-1", "net::ERR_FAILED"),
  ]);

  assert.equal(result.failedRequestCount, 1);
  assert.equal(result.transferTotalsComplete, false);
});

test("drains pre-existing events before capturing a route", async () => {
  const calls = [];
  const pages = [
    { cursor: 1_000, hasMore: true },
    { cursor: 2_000, hasMore: false },
  ];
  const cdp = {
    async readEvents(options) {
      calls.push(options);
      return pages.shift();
    },
  };

  assert.equal(await drainEventCursor(cdp), 2_000);
  assert.equal(calls[0].afterSequence, undefined);
  assert.equal(calls[1].afterSequence, 1_000);
  assert.equal(calls[0].limit, 1_000);
});

test("retains truncation reported by any event page", async () => {
  const pages = [
    { events: [{ method: "first" }], cursor: 1, hasMore: true, truncated: true },
    { events: [{ method: "last" }], cursor: 2, hasMore: false, truncated: false },
  ];
  const cdp = {
    async readEvents() {
      return pages.shift();
    },
  };

  const result = await readAllEvents(cdp, 0, ["first", "last"]);

  assert.equal(result.truncated, true);
  assert.equal(result.events.length, 2);
});

test("surfaces and rejects missing decoded script sources", async () => {
  const coverage = await summarizeCoverage(
    {
      async send() {
        throw new Error("script context disappeared");
      },
    },
    [
      {
        scriptId: "script-1",
        url: "https://app.test/_next/static/missing.js",
        functions: [],
      },
    ],
  );

  assert.equal(coverage.sourceFailures.length, 1);
  assert.throws(() => assertCoverageComplete(coverage), /1 script source/);
});

function request(requestId, url, timestamp, type = "Script") {
  return {
    method: "Network.requestWillBeSent",
    params: { requestId, request: { url }, timestamp, type },
  };
}

function finished(requestId, encodedDataLength) {
  return {
    method: "Network.loadingFinished",
    params: { requestId, encodedDataLength },
  };
}

function failed(requestId, errorText) {
  return {
    method: "Network.loadingFailed",
    params: { requestId, errorText },
  };
}
