const NETWORK_METHODS = [
  "Network.requestWillBeSent",
  "Network.responseReceived",
  "Network.loadingFinished",
  "Network.loadingFailed",
];

const HEAVY_MARKERS = {
  editor: /(?:ProseMirror|@tiptap|tiptap)/i,
  pdf: /(?:GlobalWorkerOptions|PDFWorker|pdf\.worker|pdfjs|react-pdf)/i,
  templateEditor: /(?:Node set to icon only|Create new template|TemplateEditor)/i,
};

export function usedCoverageLength(entry) {
  const byKey = new Map();
  for (const fn of entry.functions ?? []) {
    for (const range of fn.ranges ?? []) {
      const key = `${range.startOffset}:${range.endOffset}`;
      const prior = byKey.get(key);
      if (!prior || range.count < prior.count) {
        byKey.set(key, {
          start: range.startOffset,
          end: range.endOffset,
          count: range.count,
        });
      }
    }
  }
  const ranges = [...byKey.values()].sort(
    (left, right) =>
      left.start - right.start ||
      right.end - left.end ||
      left.count - right.count,
  );
  const roots = [];
  const stack = [];
  for (const range of ranges) {
    range.children = [];
    while (stack.length && range.start >= stack.at(-1).end) stack.pop();
    while (stack.length && range.end > stack.at(-1).end) stack.pop();
    if (stack.length) stack.at(-1).children.push(range);
    else roots.push(range);
    stack.push(range);
  }

  function calculate(node) {
    let total = node.count > 0 ? node.end - node.start : 0;
    for (const child of node.children) {
      if (node.count > 0) total -= child.end - child.start;
      total += calculate(child);
    }
    return total;
  }

  return roots.reduce((sum, root) => sum + calculate(root), 0);
}

export function summarizeScriptRequests(
  events,
  { navigationWindowMs = 25 } = {},
) {
  const requests = new Map();
  for (const event of events) {
    const requestId = event.params?.requestId;
    if (!requestId) continue;
    const request = requests.get(requestId) ?? { requestId };
    if (event.method === "Network.requestWillBeSent") {
      request.url = event.params.request?.url;
      request.type = event.params.type;
      request.timestamp = event.params.timestamp;
    } else if (event.method === "Network.loadingFinished") {
      request.transferredBytes = event.params.encodedDataLength ?? 0;
      request.transferComplete = true;
    } else if (event.method === "Network.loadingFailed") {
      request.failed = event.params.errorText ?? "failed";
    }
    requests.set(requestId, request);
  }

  const scriptRequests = [...requests.values()]
    .map((request) => ({ ...request, scope: scriptScope(request) }))
    .filter((request) => request.scope !== null)
    .sort((left, right) => left.timestamp - right.timestamp);
  const firstTimestamp = scriptRequests[0]?.timestamp ?? 0;
  const scripts = scriptRequests.map((request) => ({
    file: new URL(request.url).pathname.split("/").at(-1),
    url: request.url,
    atMs: Math.round((request.timestamp - firstTimestamp) * 1_000),
    transferredBytes: request.transferredBytes ?? 0,
    transferComplete: request.transferComplete ?? false,
    failed: request.failed,
    scope: request.scope,
  }));
  const transferredBytes = scripts.reduce(
    (sum, script) => sum + script.transferredBytes,
    0,
  );
  const mainFrameTransferredBytes = scripts
    .filter((script) => script.scope === "main-frame")
    .reduce((sum, script) => sum + script.transferredBytes, 0);
  const workerTransferredBytes = scripts
    .filter((script) => script.scope === "worker")
    .reduce((sum, script) => sum + script.transferredBytes, 0);
  const workerRequestCount = scripts.filter(
    (script) => script.scope === "worker",
  ).length;
  const incompleteWorkerTransferCount = scripts.filter(
    (script) =>
      script.scope === "worker" && !script.transferComplete && !script.failed,
  ).length;
  const incompleteTransferCount = scripts.filter(
    (script) => !script.transferComplete && !script.failed,
  ).length;
  const failedRequestCount = scripts.filter((script) => script.failed).length;
  const navigationTransferredBytes = scripts
    .filter((script) => script.atMs <= navigationWindowMs)
    .reduce((sum, script) => sum + script.transferredBytes, 0);

  return {
    scripts,
    observedTransferredBytes: transferredBytes,
    mainFrameTransferredBytes,
    observedWorkerTransferredBytes: workerTransferredBytes,
    workerRequestCount,
    incompleteWorkerTransferCount,
    incompleteTransferCount,
    failedRequestCount,
    transferTotalsComplete:
      incompleteTransferCount === 0 && failedRequestCount === 0,
    navigationObservedTransferredBytes: navigationTransferredBytes,
    laterObservedTransferredBytes: transferredBytes - navigationTransferredBytes,
  };
}

function scriptScope(request) {
  if (!request.url) return null;
  if (/\/pdf\.worker\.min\.mjs(?:\?|$)/.test(request.url)) return "worker";
  if (
    request.url.includes("/_next/static/") &&
    (request.type === "Script" || /\.(?:js|mjs)(?:\?|$)/.test(request.url))
  ) {
    return "main-frame";
  }
  return null;
}

export async function drainEventCursor(cdp, methods = NETWORK_METHODS) {
  let cursor;
  for (;;) {
    const page = await cdp.readEvents({
      ...(cursor === undefined ? {} : { afterSequence: cursor }),
      methods,
      limit: 1_000,
      timeoutMs: 0,
    });
    cursor = page.cursor;
    if (!page.hasMore) return cursor;
  }
}

export async function measureColdClientRuntime({
  cdp,
  url,
  navigate,
  waitForLoad,
  wait,
  settleMs = 2_000,
  navigationWindowMs = 25,
}) {
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Debugger.enable");
  await cdp.send("Profiler.enable");
  const cursor = await drainEventCursor(cdp);
  await cdp.send("Profiler.startPreciseCoverage", {
    callCount: true,
    detailed: true,
    allowTriggeredUpdates: false,
  });

  try {
    await navigate(url);
    await waitForLoad();
    await wait(settleMs);
    const coverage = (await cdp.send("Profiler.takePreciseCoverage")).result
      .filter((entry) => entry.url.includes("/_next/static/"));
    const eventPage = await readAllEvents(cdp, cursor, NETWORK_METHODS);
    const sources = await summarizeCoverage(cdp, coverage);
    assertCoverageComplete(sources);
    return {
      url,
      requests: summarizeScriptRequests(eventPage.events, {
        navigationWindowMs,
      }),
      coverage: sources,
      eventsTruncated: eventPage.truncated,
    };
  } finally {
    await cdp.send("Profiler.stopPreciseCoverage").catch(() => {});
    await cdp.send("Profiler.disable").catch(() => {});
    await cdp.send("Debugger.disable").catch(() => {});
    await cdp
      .send("Network.setCacheDisabled", { cacheDisabled: false })
      .catch(() => {});
  }
}

export async function summarizeCoverage(cdp, entries) {
  const byUrl = new Map();
  const sourceFailures = [];
  for (const entry of entries) {
    let source = "";
    try {
      source = (
        await cdp.send("Debugger.getScriptSource", {
          scriptId: entry.scriptId,
        })
      ).scriptSource ?? "";
    } catch (error) {
      sourceFailures.push({
        url: entry.url,
        scriptId: entry.scriptId,
        reason: error instanceof Error ? error.message : "unknown error",
      });
    }
    const markers = Object.entries(HEAVY_MARKERS)
      .filter(([, pattern]) => pattern.test(source))
      .map(([name]) => name);
    const previous = byUrl.get(entry.url) ?? {
      decodedSourceBytes: 0,
      executedOffsets: 0,
      markers: [],
    };
    byUrl.set(entry.url, {
      decodedSourceBytes: Math.max(
        previous.decodedSourceBytes,
        new TextEncoder().encode(source).byteLength,
      ),
      executedOffsets: Math.max(
        previous.executedOffsets,
        usedCoverageLength(entry),
      ),
      markers: [...new Set([...previous.markers, ...markers])].sort(),
    });
  }

  const scripts = [...byUrl.entries()].map(([url, detail]) => ({
    url,
    ...detail,
  }));
  return {
    scripts,
    decodedSourceBytes: scripts.reduce(
      (sum, script) => sum + script.decodedSourceBytes,
      0,
    ),
    executedOffsets: scripts.reduce(
      (sum, script) => sum + script.executedOffsets,
      0,
    ),
    markerChunks: scripts.filter((script) => script.markers.length > 0),
    sourceFailures,
  };
}

export function assertCoverageComplete(coverage) {
  if (coverage.sourceFailures.length > 0) {
    throw new Error(
      `Cold runtime probe could not read ${coverage.sourceFailures.length} script source${coverage.sourceFailures.length === 1 ? "" : "s"}.`,
    );
  }
}

export async function readAllEvents(cdp, afterSequence, methods) {
  const events = [];
  let cursor = afterSequence;
  let truncated = false;
  for (;;) {
    const page = await cdp.readEvents({
      afterSequence: cursor,
      methods,
      limit: 1_000,
      timeoutMs: 1_000,
    });
    events.push(...page.events);
    cursor = page.cursor;
    truncated ||= page.truncated;
    if (!page.hasMore) {
      return { events, cursor, truncated };
    }
  }
}
