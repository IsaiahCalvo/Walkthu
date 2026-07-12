import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";

loadEnv(".env.local");
loadEnv("apps/web/.env.local");

const BASE_URL = process.env.STRESS_BASE_URL ?? "http://localhost:3000";
const PRIMARY_ID = process.env.STRESS_PRIMARY_WALKTHROUGH_ID;
const SECONDARY_ID = process.env.STRESS_SECONDARY_WALKTHROUGH_ID;
const STORAGE_KEY = "walkthrough.openTabIds.v1";
const MAX_PDF_OPEN_MS = Number(process.env.STRESS_MAX_PDF_OPEN_MS ?? 15_000);
const MAX_CACHED_TAB_SWITCH_MS = Number(
  process.env.STRESS_MAX_CACHED_TAB_SWITCH_MS ?? 750,
);

class StressPreflightError extends Error {
  constructor(message) {
    super(message);
    this.name = "StressPreflightError";
  }
}

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] ||= value;
  }
}

function preflightHttpUrlIssue(name, value) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return null;
    }
  } catch {
    // Return the redacted setup issue below.
  }

  return `${name} must be a valid http(s) URL for viewer stress replay.`;
}

function firstDeveloperEmail() {
  return (process.env.WALKTHROUGH_DEVELOPER_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean)[0];
}

function validatePreflight() {
  const issues = [];
  const baseUrlIssue = preflightHttpUrlIssue("STRESS_BASE_URL", BASE_URL);
  if (baseUrlIssue) issues.push(baseUrlIssue);
  for (const [name, description] of [
    [
      "STRESS_PRIMARY_WALKTHROUGH_ID",
      "Set this to a large non-production walkthrough id.",
    ],
    [
      "STRESS_SECONDARY_WALKTHROUGH_ID",
      "Set this to a second walkthrough id owned by the same developer account.",
    ],
    [
      "NEXT_PUBLIC_SUPABASE_URL",
      "Set this in .env.local or apps/web/.env.local.",
    ],
    [
      "SUPABASE_SERVICE_ROLE_KEY",
      "Required only for authenticated Tier 2 replay magic-link generation.",
    ],
  ]) {
    if (!process.env[name]?.trim()) {
      issues.push(`Missing ${name} for viewer stress replay. ${description}`);
    }
  }

  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    const supabaseUrlIssue = preflightHttpUrlIssue(
      "NEXT_PUBLIC_SUPABASE_URL",
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    );
    if (supabaseUrlIssue) issues.push(supabaseUrlIssue);
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() &&
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  ) {
    issues.push(
      "Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY for viewer stress replay.",
    );
  }
  if (!firstDeveloperEmail()) {
    issues.push(
      "Missing WALKTHROUGH_DEVELOPER_EMAILS for viewer stress replay. The first email must be allowed to open both fixture walkthroughs.",
    );
  }
  if (!Number.isFinite(MAX_PDF_OPEN_MS) || MAX_PDF_OPEN_MS <= 0) {
    issues.push("STRESS_MAX_PDF_OPEN_MS must be a positive number when set.");
  }
  if (
    !Number.isFinite(MAX_CACHED_TAB_SWITCH_MS) ||
    MAX_CACHED_TAB_SWITCH_MS <= 0
  ) {
    issues.push(
      "STRESS_MAX_CACHED_TAB_SWITCH_MS must be a positive number when set.",
    );
  }

  if (issues.length > 0) {
    throw new StressPreflightError(
      `Viewer stress replay preflight failed:\n- ${issues.join("\n- ")}`,
    );
  }
}

async function loadPlaywrightChromium() {
  try {
    const playwright = await import("playwright");
    return playwright.chromium;
  } catch {
    throw new StressPreflightError(
      "Playwright is not installed as a direct repo dependency. Install it manually for Tier 2 replay, for example: npm install --no-save playwright. Do not add this replay to CI until the dependency lane is settled.",
    );
  }
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

function makeStats() {
  return {
    consoleErrors: 0,
    consoleWarnings: 0,
    maxDepthErrors: 0,
    effectDependencyWarnings: 0,
    rscRequests: 0,
    detailsRequests: 0,
    floorAssetRequests: 0,
    serverActions: 0,
    failedRequests: 0,
    wheelDispatches: 0,
    wheelDispatchFailures: 0,
    zoomWheelEvents: 0,
    zoomApplyEvents: 0,
    renderStarts: 0,
    renderSuccesses: 0,
    highFidelityTiles: 0,
    sharpRenderStarts: 0,
    sharpRenderSkips: 0,
    sharpRenderCompletes: 0,
    sharpSwapStarts: 0,
    sharpSwapCompletes: 0,
    sharpOldContentStayedVisible: 0,
    renderPages: new Set(),
    renderMs: [],
    frameSamples: [],
    worstFrameMs: 0,
    pageCounterSamples: [],
    scrollSamples: [],
    zoomTextSamples: [],
    transformSamples: [],
    blankCanvasSamples: [],
    chromeSamples: [],
    fidelitySamples: [],
    annotationSamples: [],
    renderLifecycleEvents: [],
    sampleErrors: [],
    sampleWarnings: [],
  };
}

function summarizeStats(stats) {
  const pageCounters = stats.pageCounterSamples.map((sample) => sample.pageText);
  const pageChanges = pageCounters.filter(
    (value, index) => index > 0 && value !== pageCounters[index - 1],
  ).length;
  let pageCounterOscillations = 0;
  for (let index = 2; index < pageCounters.length; index += 1) {
    if (
      pageCounters[index] === pageCounters[index - 2] &&
      pageCounters[index] !== pageCounters[index - 1]
    ) {
      pageCounterOscillations += 1;
    }
  }
  const scrollJumps = stats.scrollSamples.filter((sample, index) => {
    if (index === 0) return false;
    const prev = stats.scrollSamples[index - 1];
    return (
      Math.abs(sample.scrollLeft - prev.scrollLeft) > 2 ||
      Math.abs(sample.scrollTop - prev.scrollTop) > 2
    );
  }).length;
  return {
    consoleErrors: stats.consoleErrors,
    consoleWarnings: stats.consoleWarnings,
    maxDepthErrors: stats.maxDepthErrors,
    effectDependencyWarnings: stats.effectDependencyWarnings,
    rscRequests: stats.rscRequests,
    detailsRequests: stats.detailsRequests,
    floorAssetRequests: stats.floorAssetRequests,
    serverActions: stats.serverActions,
    failedRequests: stats.failedRequests,
    wheelDispatches: stats.wheelDispatches,
    wheelDispatchFailures: stats.wheelDispatchFailures,
    zoomWheelEvents: stats.zoomWheelEvents,
    zoomApplyEvents: stats.zoomApplyEvents,
    renderStarts: stats.renderStarts,
    renderSuccesses: stats.renderSuccesses,
    highFidelityTiles: stats.highFidelityTiles,
    sharpRenderStarts: stats.sharpRenderStarts,
    sharpRenderSkips: stats.sharpRenderSkips,
    sharpRenderCompletes: stats.sharpRenderCompletes,
    sharpSwapStarts: stats.sharpSwapStarts,
    sharpSwapCompletes: stats.sharpSwapCompletes,
    sharpOldContentStayedVisible: stats.sharpOldContentStayedVisible,
    renderPages: [...stats.renderPages].sort((a, b) => a - b),
    renderMs: {
      p50: percentile(stats.renderMs, 0.5),
      p90: percentile(stats.renderMs, 0.9),
      p95: percentile(stats.renderMs, 0.95),
      max: stats.renderMs.length ? Math.max(...stats.renderMs) : null,
    },
    fps: stats.frameSamples.length
      ? Math.round(
          (stats.frameSamples.reduce((sum, sample) => sum + sample.fps, 0) /
            stats.frameSamples.length) *
            10,
        ) / 10
      : null,
    worstFrameMs: stats.worstFrameMs,
    frameSpikesOver100ms: stats.frameSamples.filter(
      (sample) => sample.worstFrameMs > 100,
    ).length,
    frameSpikesOver250ms: stats.frameSamples.filter(
      (sample) => sample.worstFrameMs > 250,
    ).length,
    pageCounterChanges: pageChanges,
    pageCounterOscillations,
    pageCounterValues: [...new Set(pageCounters)],
    zoomTextValues: [...new Set(stats.zoomTextSamples.filter(Boolean))],
    transformValues: [...new Set(stats.transformSamples.filter(Boolean))],
    scrollJumps,
    blankCanvasSamples: stats.blankCanvasSamples,
    chromeFailures: stats.chromeSamples.filter((sample) =>
      Object.values(sample.visible).some((value) => value === false),
    ),
    fidelitySamples: stats.fidelitySamples,
    annotationSamples: stats.annotationSamples,
    renderLifecycleEvents: stats.renderLifecycleEvents,
    sampleErrors: stats.sampleErrors,
    sampleWarnings: stats.sampleWarnings,
  };
}

function summarizeViewerPerf(viewerPerf) {
  const events = Array.isArray(viewerPerf?.events) ? viewerPerf.events : [];
  const fidelityEvents = events.filter((event) => event.type === "pdf-fidelity");
  const zoomEvents = events.filter((event) => event.type === "zoom");
  const tileCompletes = fidelityEvents.filter(
    (event) => event.payload?.stage === "tile-complete",
  );
  const tilePlans = fidelityEvents.filter(
    (event) => event.payload?.stage === "tile-plan",
  );
  const tileCacheHits = fidelityEvents.filter(
    (event) => event.payload?.stage === "tile-cache-hit",
  );
  const tilePending = fidelityEvents.filter(
    (event) => event.payload?.stage === "tile-pending",
  );
  const renderMs = tileCompletes
    .map((event) => Number(event.payload?.renderMs))
    .filter(Number.isFinite);
  const worstZoomFrameMs = zoomEvents
    .map((event) => Number(event.payload?.worstFrameMs))
    .filter(Number.isFinite);

  return {
    totalEvents: events.length,
    tilePlans: tilePlans.length,
    tileCompletes: tileCompletes.length,
    tileCacheHits: tileCacheHits.length,
    tilePendingSkips: tilePending.length,
    tileRenderMs: {
      p50: percentile(renderMs, 0.5),
      p90: percentile(renderMs, 0.9),
      p95: percentile(renderMs, 0.95),
      max: renderMs.length ? Math.max(...renderMs) : null,
    },
    zoom: {
      events: zoomEvents.length,
      blockedEvents: zoomEvents.filter(
        (event) => event.payload?.inputBlockedOrDelayed === true,
      ).length,
      worstFrameMs: worstZoomFrameMs.length ? Math.max(...worstZoomFrameMs) : null,
    },
  };
}

function summarizeBrowserMetrics(metrics) {
  const byName = {};
  for (const metric of metrics) {
    if (!metric || typeof metric.name !== "string") continue;
    const entry = (byName[metric.name] ??= {
      count: 0,
      values: [],
      p50: null,
      p90: null,
      p95: null,
      max: null,
      keys: {},
    });
    entry.count += 1;
    const value = Number(metric.value);
    if (Number.isFinite(value)) entry.values.push(value);
    const key = metric.detail?.key;
    if (typeof key === "string") {
      entry.keys[key] = (entry.keys[key] ?? 0) + 1;
    }
  }

  for (const entry of Object.values(byName)) {
    entry.p50 = percentile(entry.values, 0.5);
    entry.p90 = percentile(entry.values, 0.9);
    entry.p95 = percentile(entry.values, 0.95);
    entry.max = entry.values.length ? Math.max(...entry.values) : null;
    delete entry.values;
  }

  return {
    total: metrics.length,
    byName,
  };
}

async function collectBrowserMetrics(page) {
  return page.evaluate(() => window.__walkthroughPerfMetrics ?? []);
}

async function clearBrowserMetrics(page) {
  await page.evaluate(() => {
    window.__walkthroughPerfMetrics = [];
    performance.clearMarks();
    performance.clearMeasures();
  });
}

function assertStressThresholds(report) {
  const failures = [];
  const cachedSections = new Set([
    "20-cached-home-walkthrough-switches",
    "20-cached-walkthrough-tab-switches",
  ]);
  const requiredChromeKeys = [
    "leftRail",
    "topBar",
    "tabs",
    "toolbar",
    "startShare",
    "zoomControls",
  ];

  for (const section of report.sections) {
    for (const field of [
      "consoleErrors",
      "maxDepthErrors",
      "effectDependencyWarnings",
      "failedRequests",
    ]) {
      if (section[field] !== 0) {
        failures.push(`${section.name}: ${field}=${section[field]}`);
      }
    }
    if (section.pageCounterOscillations !== 0) {
      failures.push(
        `${section.name}: pageCounterOscillations=${section.pageCounterOscillations}`,
      );
    }
    if (section.wheelDispatchFailures !== 0) {
      failures.push(
        `${section.name}: wheelDispatchFailures=${section.wheelDispatchFailures}`,
      );
    }
    if (cachedSections.has(section.name)) {
      if (section.detailsRequests !== 0) {
        failures.push(`${section.name}: detailsRequests=${section.detailsRequests}`);
      }
      if (section.floorAssetRequests !== 0) {
        failures.push(
          `${section.name}: floorAssetRequests=${section.floorAssetRequests}`,
        );
      }
      if (section.serverActions !== 0) {
        failures.push(`${section.name}: serverActions=${section.serverActions}`);
      }
    }
    for (const sample of section.chromeFailures) {
      for (const key of requiredChromeKeys) {
        if (sample.visible?.[key] === false) {
          failures.push(`${section.name}: chrome ${key} hidden at ${sample.atMs}ms`);
          break;
        }
      }
    }
  }

  const pdfOpen =
    report.browserMetrics.pdfOpen.summary.byName["pdf.open"] ?? null;
  if (!pdfOpen || pdfOpen.count < 1) {
    failures.push("browserMetrics: missing pdf.open metric");
  } else if (pdfOpen.max !== null && pdfOpen.max > MAX_PDF_OPEN_MS) {
    failures.push(
      `browserMetrics: pdf.open max ${pdfOpen.max.toFixed(1)}ms exceeds ${MAX_PDF_OPEN_MS}ms`,
    );
  }

  const tabSwitch =
    report.browserMetrics.cachedBeforeRefresh.summary.byName["tab.switch"] ?? null;
  if (!tabSwitch || tabSwitch.count < 20) {
    failures.push("browserMetrics: fewer than 20 cached tab.switch metrics");
  } else if (
    tabSwitch.p95 !== null &&
    tabSwitch.p95 > MAX_CACHED_TAB_SWITCH_MS
  ) {
    failures.push(
      `browserMetrics: tab.switch p95 ${tabSwitch.p95.toFixed(1)}ms exceeds ${MAX_CACHED_TAB_SWITCH_MS}ms`,
    );
  }

  if (failures.length > 0) {
    throw new Error(`Viewer stress replay failed thresholds:\n- ${failures.join("\n- ")}`);
  }
}

async function getAuthCookies() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const email = firstDeveloperEmail();
  if (!supabaseUrl || !serviceRole || !publishableKey || !email) {
    throw new StressPreflightError(
      "Missing Supabase auth env for viewer stress replay. Re-run after fixing preflight output.",
    );
  }

  const admin = createClient(supabaseUrl, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (linkError) throw linkError;

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: verified, error: verifyError } = await authClient.auth.verifyOtp({
    type: "magiclink",
    token_hash: link.properties.hashed_token,
  });
  if (verifyError) throw verifyError;

  const cookies = [];
  const browserClient = createBrowserClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll() {
        return cookies;
      },
      setAll(items) {
        for (const item of items) {
          const index = cookies.findIndex((cookie) => cookie.name === item.name);
          if (index >= 0) cookies.splice(index, 1);
          if (item.options?.maxAge !== 0) {
            cookies.push({ name: item.name, value: item.value });
          }
        }
      },
    },
  });
  const { error: setError } = await browserClient.auth.setSession({
    access_token: verified.session.access_token,
    refresh_token: verified.session.refresh_token,
  });
  if (setError) throw setError;
  return cookies.map((cookie) => ({ ...cookie, url: BASE_URL }));
}

async function collectSnapshot(page) {
  return page.evaluate(() => {
    function isDisplayedElement(node) {
      if (!(node instanceof HTMLElement)) return false;
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return (
        rect.width > 1 &&
        rect.height > 1 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity || 1) > 0.01
      );
    }

    function visibleViewer() {
      const viewers = [...document.querySelectorAll('[data-testid="walkthrough-viewer"]')];
      return (
        viewers.find((viewer) => {
          const parent = viewer.parentElement;
          return isDisplayedElement(parent) && isDisplayedElement(viewer);
        }) ?? viewers[0] ?? null
      );
    }

    function canvasStats() {
      const viewer = visibleViewer();
      const viewport =
        viewer?.querySelector('[data-testid="viewer-viewport"]') ?? viewer;
      const viewportRect = viewport?.getBoundingClientRect() ?? {
        left: 0,
        top: 0,
        right: innerWidth,
        bottom: innerHeight,
      };
      const canvases = viewer ? [...viewer.querySelectorAll("canvas")] : [];
      let blank = 0;
      let visibleShimmers = 0;
      let visible = 0;
      for (const canvas of canvases) {
        const rect = canvas.getBoundingClientRect();
        const isVisible =
          rect.width > 1 &&
          rect.height > 1 &&
          rect.right > viewportRect.left &&
          rect.left < viewportRect.right &&
          rect.bottom > viewportRect.top &&
          rect.top < viewportRect.bottom;
        if (!isVisible) continue;
        visible += 1;
        if (canvas.width === 0 || canvas.height === 0) {
          blank += 1;
        }
      }
      const shimmers = viewer ? [...viewer.querySelectorAll('[data-testid="pdf-page-shimmer"]')] : [];
      for (const shimmer of shimmers) {
        const rect = shimmer.getBoundingClientRect();
        const isVisible =
          rect.width > 1 &&
          rect.height > 1 &&
          rect.right > viewportRect.left &&
          rect.left < viewportRect.right &&
          rect.bottom > viewportRect.top &&
          rect.top < viewportRect.bottom;
        if (isVisible) visibleShimmers += 1;
      }
      blank += visibleShimmers;
      return { total: canvases.length, visible, visibleShimmers, blank };
    }

    const viewer = visibleViewer();
    const viewport = viewer?.querySelector('[data-testid="viewer-viewport"]') ?? null;
    const zoomLayer = viewport?.firstElementChild ?? null;
    const transform = zoomLayer instanceof HTMLElement ? zoomLayer.style.transform : null;
    const displayedScale = Number(transform?.match(/scale\(([^)]+)\)/)?.[1] ?? 1);
    const topBar = viewer?.querySelector('[data-testid="viewer-top-bar"]') ?? null;
    const isVisible = (node) => {
      if (!(node instanceof HTMLElement)) return false;
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return (
        rect.width > 1 &&
        rect.height > 1 &&
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < innerHeight &&
        rect.left < innerWidth &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity || 1) > 0.01
      );
    };
    const visibleCanvases = viewer
      ? [...viewer.querySelectorAll("canvas")]
          .map((canvas) => {
            const rect = canvas.getBoundingClientRect();
            if (
              rect.width <= 1 ||
              rect.height <= 1 ||
              rect.bottom <= 0 ||
              rect.right <= 0 ||
              rect.top >= innerHeight ||
              rect.left >= innerWidth
            ) {
              return null;
            }
            return {
              bitmapWidth: canvas.width,
              bitmapHeight: canvas.height,
              cssWidth: Math.round(rect.width * 10) / 10,
              cssHeight: Math.round(rect.height * 10) / 10,
              bitmapToDisplayedCssRatio:
                rect.width > 0
                  ? Math.round((canvas.width / rect.width) * 1000) / 1000
                  : null,
            };
          })
          .filter(Boolean)
      : [];
    const visibleHighFidelityTiles = viewer
      ? [...viewer.querySelectorAll("[data-pdf-high-fidelity-tile]")]
          .map((tile) => {
            if (!(tile instanceof HTMLElement)) return null;
            const rect = tile.getBoundingClientRect();
            if (
              rect.width <= 1 ||
              rect.height <= 1 ||
              rect.bottom <= 0 ||
              rect.right <= 0 ||
              rect.top >= innerHeight ||
              rect.left >= innerWidth
            ) {
              return null;
            }
            const rasterScale = Number(tile.dataset.rasterScale ?? 0);
            const displayedScale = Number(tile.dataset.displayedScale ?? 0);
            const bitmapWidth = Number(tile.dataset.bitmapWidth ?? 0);
            const bitmapHeight = Number(tile.dataset.bitmapHeight ?? 0);
            return {
              bitmapWidth,
              bitmapHeight,
              cssWidth: Math.round(rect.width * 10) / 10,
              cssHeight: Math.round(rect.height * 10) / 10,
              rasterScale,
              displayedScale,
              rasterToDisplayRatio:
                displayedScale > 0
                  ? Math.round((rasterScale / displayedScale) * 1000) / 1000
                  : null,
              fullPageRasterScale: Number(tile.dataset.fullPageRasterScale ?? 0),
            };
          })
          .filter(Boolean)
      : [];
    const visibleSharpPageBitmaps = viewer
      ? [...viewer.querySelectorAll("[data-pdf-sharp-page-bitmap]")]
          .map((bitmap) => {
            if (!(bitmap instanceof HTMLElement)) return null;
            const rect = bitmap.getBoundingClientRect();
            if (
              rect.width <= 1 ||
              rect.height <= 1 ||
              rect.bottom <= 0 ||
              rect.right <= 0 ||
              rect.top >= innerHeight ||
              rect.left >= innerWidth
            ) {
              return null;
            }
            return {
              bitmapWidth: Number(bitmap.dataset.bitmapWidth ?? 0),
              bitmapHeight: Number(bitmap.dataset.bitmapHeight ?? 0),
              cssWidth: Math.round(rect.width * 10) / 10,
              cssHeight: Math.round(rect.height * 10) / 10,
              rasterScale: Number(bitmap.dataset.rasterScale ?? 0),
              dpr: Number(bitmap.dataset.dpr ?? 0),
            };
          })
          .filter(Boolean)
      : [];
    const zoomText =
      viewer
        ?.querySelector('[data-testid="zoom-controls"]')
        ?.textContent?.replace(/\s+/g, " ")
        .trim() ?? null;
    return {
      url: location.href,
      title: document.title,
      zoomText,
      displayedScale,
      zoomLayerTransform: transform,
      activeTool:
        viewer
          .querySelector('[data-testid="viewer-toolbar"] [data-active="true"]')
          ?.getAttribute("data-tool") ?? null,
      activeTab:
        [...document.querySelectorAll('[data-testid="tab-pill-walkthrough"]')]
          .find((tab) => tab.getAttribute("data-active") === "true")
          ?.getAttribute("data-walkthrough-id") ?? null,
      scrollLeft: document.scrollingElement?.scrollLeft ?? 0,
      scrollTop: document.scrollingElement?.scrollTop ?? 0,
      pageWrappers: document.querySelectorAll("[data-page-key]").length,
      pdfRenderers: [...document.querySelectorAll('[data-testid="pdf-renderer"]')].map(
        (renderer) => renderer.getAttribute("data-state") ?? "active",
      ),
      canvases: canvasStats(),
      toolsMounted: {
        viewerToolbar: Boolean(viewer?.querySelector('[data-testid="viewer-toolbar"]')),
        viewerTopBar: Boolean(topBar),
        zoomControls: Boolean(viewer?.querySelector('[data-testid="zoom-controls"]')),
        recordingToggle: Boolean(viewer?.querySelector('[data-testid="recording-toggle"]')),
        shareButton: [...(topBar?.querySelectorAll("button") ?? [])].some(
          (button) => button.textContent?.trim() === "Share",
        ),
        floorRail: Boolean(document.querySelector('[data-testid="floor-rail"]')),
      },
      chromeVisible: {
        leftRail: isVisible(document.querySelector('[data-testid="floor-rail"]')),
        rightRail: isVisible(document.querySelector('[data-testid="global-workspace-panel"]')),
        topBar: isVisible(topBar),
        tabs: isVisible(document.querySelector('[data-testid="tab-pill-home"]')),
        toolbar: isVisible(viewer?.querySelector('[data-testid="viewer-toolbar"]')),
        startShare: isVisible(viewer?.querySelector('[data-testid="recording-toggle"]')) &&
          [...(topBar?.querySelectorAll("button") ?? [])].some(
            (button) => button.textContent?.trim() === "Share" && isVisible(button),
          ),
        zoomControls: isVisible(viewer?.querySelector('[data-testid="zoom-controls"]')),
      },
      visibleCanvases,
      visibleHighFidelityTiles,
      visibleSharpPageBitmaps,
      importedAnnotationLayers: viewer?.querySelectorAll(
        "[data-pdf-imported-annotation-layer]",
      ).length ?? 0,
      importedAnnotationSelectable: viewer?.querySelectorAll(
        "[data-pdf-imported-annotation-id]",
      ).length ?? 0,
      canvasAnnotationCount: viewer?.querySelectorAll("[data-annotation-id]").length ?? 0,
      pinCount: viewer?.querySelectorAll("[data-pin-id]").length ?? 0,
    };
  });
}

async function sampleDuring(page, stats, durationMs, everyMs = 100) {
  const start = Date.now();
  while (Date.now() - start < durationMs) {
    const snapshot = await collectSnapshot(page);
    stats.pageCounterSamples.push({
      atMs: Date.now() - start,
      pageText: snapshot.zoomText?.match(/\d+\s*·\s*\d+/)?.[0] ?? snapshot.zoomText,
    });
    stats.scrollSamples.push({
      atMs: Date.now() - start,
      scrollLeft: snapshot.scrollLeft,
      scrollTop: snapshot.scrollTop,
    });
    stats.zoomTextSamples.push(snapshot.zoomText);
    stats.transformSamples.push(snapshot.zoomLayerTransform);
    stats.blankCanvasSamples.push({
      atMs: Date.now() - start,
      ...snapshot.canvases,
    });
    stats.chromeSamples.push({
      atMs: Date.now() - start,
      visible: snapshot.chromeVisible,
    });
    stats.fidelitySamples.push({
      atMs: Date.now() - start,
      displayedScale: snapshot.displayedScale,
      zoomText: snapshot.zoomText,
      visibleCanvases: snapshot.visibleCanvases,
      visibleHighFidelityTiles: snapshot.visibleHighFidelityTiles,
      visibleSharpPageBitmaps: snapshot.visibleSharpPageBitmaps,
    });
    stats.annotationSamples.push({
      atMs: Date.now() - start,
      importedAnnotationLayers: snapshot.importedAnnotationLayers,
      importedAnnotationSelectable: snapshot.importedAnnotationSelectable,
      canvasAnnotationCount: snapshot.canvasAnnotationCount,
      pinCount: snapshot.pinCount,
    });
    const frame = await page.evaluate(() => {
      const tracker = window.__viewerStressFrames;
      if (!tracker) return { fps: null, worstFrameMs: 0 };
      const elapsed = Math.max(performance.now() - tracker.start, 1);
      const worstFrameMs = Math.round((tracker.worstSinceSample ?? 0) * 10) / 10;
      tracker.worstSinceSample = 0;
      return {
        fps: (tracker.frames / elapsed) * 1000,
        worstFrameMs,
      };
    });
    if (typeof frame.fps === "number") stats.frameSamples.push(frame);
    if (typeof frame.worstFrameMs === "number") {
      stats.worstFrameMs = Math.max(stats.worstFrameMs, frame.worstFrameMs);
    }
    await page.waitForTimeout(everyMs);
  }
}

async function dispatchViewerWheel(page, box, options) {
  return page.evaluate(
    ({ clientX, clientY, deltaX, deltaY, ctrlKey, shiftKey }) => {
      function isDisplayedElement(node) {
        if (!(node instanceof HTMLElement)) return false;
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return (
          rect.width > 1 &&
          rect.height > 1 &&
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          Number(style.opacity || 1) > 0.01
        );
      }

      const viewers = [...document.querySelectorAll('[data-testid="walkthrough-viewer"]')];
      const viewer =
        viewers.find((node) => {
          const parent = node.parentElement;
          return isDisplayedElement(parent) && isDisplayedElement(node);
        }) ?? viewers[0];
      const target =
        viewer?.querySelector('[data-testid="viewer-viewport"]') ??
        document.elementFromPoint(clientX, clientY);
      if (!target) return false;
      target.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          ctrlKey,
          deltaMode: 0,
          deltaX,
          deltaY,
          shiftKey,
        }),
      );
      return true;
    },
    {
      clientX: options.clientX ?? box.x + box.width * 0.55,
      clientY: options.clientY ?? box.y + box.height * 0.55,
      deltaX: options.deltaX ?? 0,
      deltaY: options.deltaY ?? 0,
      ctrlKey: options.ctrlKey ?? false,
      shiftKey: options.shiftKey ?? false,
    },
  );
}

async function findVisiblePdfInkPoint(page) {
  return page.evaluate(() => {
    function isDisplayedElement(node) {
      if (!(node instanceof HTMLElement)) return false;
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return (
        rect.width > 1 &&
        rect.height > 1 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity || 1) > 0.01
      );
    }

    const viewers = [...document.querySelectorAll('[data-testid="walkthrough-viewer"]')];
    const viewer =
      viewers.find((node) => {
        const parent = node.parentElement;
        return isDisplayedElement(parent) && isDisplayedElement(node);
      }) ?? viewers[0];
    const viewport =
      viewer?.querySelector('[data-testid="viewer-viewport"]') ?? viewer;
    if (!viewer || !viewport) return null;

    const viewportRect = viewport.getBoundingClientRect();
    const paintSources = [
      ...viewer.querySelectorAll("canvas"),
      ...viewer.querySelectorAll("[data-pdf-sharp-page-bitmap], [data-pdf-high-fidelity-tile]"),
    ];
    let best = null;

    for (const source of paintSources) {
      const rect = source.getBoundingClientRect();
      const bitmapWidth =
        source instanceof HTMLCanvasElement
          ? source.width
          : source instanceof HTMLImageElement
            ? source.naturalWidth
            : 0;
      const bitmapHeight =
        source instanceof HTMLCanvasElement
          ? source.height
          : source instanceof HTMLImageElement
            ? source.naturalHeight
            : 0;
      const left = Math.max(rect.left, viewportRect.left, 0);
      const right = Math.min(rect.right, viewportRect.right, innerWidth);
      const top = Math.max(rect.top, viewportRect.top, 0);
      const bottom = Math.min(rect.bottom, viewportRect.bottom, innerHeight);
      if (
        rect.width <= 1 ||
        rect.height <= 1 ||
        bitmapWidth <= 1 ||
        bitmapHeight <= 1 ||
        right - left <= 12 ||
        bottom - top <= 12
      ) {
        continue;
      }

      const sx0 = Math.max(0, Math.floor(((left - rect.left) / rect.width) * bitmapWidth));
      const sx1 = Math.min(bitmapWidth, Math.ceil(((right - rect.left) / rect.width) * bitmapWidth));
      const sy0 = Math.max(0, Math.floor(((top - rect.top) / rect.height) * bitmapHeight));
      const sy1 = Math.min(bitmapHeight, Math.ceil(((bottom - rect.top) / rect.height) * bitmapHeight));
      const sw = sx1 - sx0;
      const sh = sy1 - sy0;
      if (sw <= 1 || sh <= 1) continue;

      const sampleCanvas =
        source instanceof HTMLCanvasElement
          ? source
          : document.createElement("canvas");
      if (source instanceof HTMLImageElement) {
        if (!source.complete) continue;
        sampleCanvas.width = bitmapWidth;
        sampleCanvas.height = bitmapHeight;
        const imageContext = sampleCanvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!imageContext) continue;
        try {
          imageContext.drawImage(source, 0, 0, bitmapWidth, bitmapHeight);
        } catch {
          continue;
        }
      }

      const context = sampleCanvas.getContext("2d", { willReadFrequently: true });
      if (!context) continue;

      let image;
      try {
        image = context.getImageData(sx0, sy0, sw, sh);
      } catch {
        continue;
      }

      const step = Math.max(1, Math.floor(Math.min(sw, sh) / 160));
      let inkSamples = 0;
      let bestSample = null;
      const targetClientX = viewportRect.left + viewportRect.width / 2;
      const targetClientY = viewportRect.top + viewportRect.height / 2;
      for (let y = 0; y < sh; y += step) {
        for (let x = 0; x < sw; x += step) {
          const offset = (y * sw + x) * 4;
          const alpha = image.data[offset + 3];
          if (alpha < 32) continue;
          const r = image.data[offset];
          const g = image.data[offset + 1];
          const b = image.data[offset + 2];
          if (r < 235 || g < 235 || b < 235) {
            inkSamples += 1;
            const sampleCanvasX = sx0 + x;
            const sampleCanvasY = sy0 + y;
            const sampleClientX =
              rect.left + (sampleCanvasX / bitmapWidth) * rect.width;
            const sampleClientY =
              rect.top + (sampleCanvasY / bitmapHeight) * rect.height;
            const distanceToCenter = Math.hypot(
              sampleClientX - targetClientX,
              sampleClientY - targetClientY,
            );
            if (!bestSample || distanceToCenter < bestSample.distanceToCenter) {
              bestSample = {
                canvasX: sampleCanvasX,
                canvasY: sampleCanvasY,
                distanceToCenter,
              };
            }
          }
        }
      }
      if (inkSamples === 0 || !bestSample) continue;

      const canvasX = bestSample.canvasX;
      const canvasY = bestSample.canvasY;
      const clientX = rect.left + (canvasX / bitmapWidth) * rect.width;
      const clientY = rect.top + (canvasY / bitmapHeight) * rect.height;
      if (
        clientX < viewportRect.left ||
        clientX > viewportRect.right ||
        clientY < viewportRect.top ||
        clientY > viewportRect.bottom
      ) {
        continue;
      }

      if (!best || inkSamples > best.inkSamples) {
        best = {
          x: Math.round(clientX * 10) / 10,
          y: Math.round(clientY * 10) / 10,
          inkSamples,
          source: source instanceof HTMLCanvasElement ? "canvas" : "image",
          distanceToCenter: Math.round(bestSample.distanceToCenter * 10) / 10,
          canvasBitmap: `${bitmapWidth}x${bitmapHeight}`,
          canvasCss: `${Math.round(rect.width)}x${Math.round(rect.height)}`,
        };
      }
    }

    return best;
  });
}

async function waitForVisiblePdfInkPoint(page, timeoutMs = 20_000) {
  const startedAt = Date.now();
  let lastPoint = null;
  while (Date.now() - startedAt < timeoutMs) {
    lastPoint = await findVisiblePdfInkPoint(page);
    if (lastPoint) return lastPoint;
    await page.waitForTimeout(250);
  }
  return lastPoint;
}

async function resetToDefaultViewerSession(page, walkthroughId) {
  await page.evaluate((id) => {
    window.sessionStorage.removeItem(`walkthrough.viewerSession.v1:${id}`);
  }, walkthroughId);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="walkthrough-viewer"]', {
    state: "attached",
    timeout: 30_000,
  });
  await page.waitForSelector(
    'canvas, img[data-pdf-sharp-page-bitmap], img[data-pdf-high-fidelity-tile]',
    { state: "attached", timeout: 30_000 },
  );
  await page.waitForTimeout(1_000);
}

async function getActiveViewerBox(page) {
  return page.evaluate(() => {
    function isDisplayedElement(node) {
      if (!(node instanceof HTMLElement)) return false;
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return (
        rect.width > 1 &&
        rect.height > 1 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity || 1) > 0.01
      );
    }

    const viewers = [...document.querySelectorAll('[data-testid="walkthrough-viewer"]')];
    const viewer =
      viewers.find((node) => {
        const parent = node.parentElement;
        return isDisplayedElement(parent) && isDisplayedElement(node);
      }) ??
      viewers[0];
    if (!viewer) return null;
    const rect = viewer.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
}

async function screenshotAroundPoint(page, outDir, name, point) {
  const viewport = page.viewportSize() ?? { width: 1440, height: 950 };
  const width = Math.min(520, viewport.width);
  const height = Math.min(360, viewport.height);
  const x = Math.max(0, Math.min(viewport.width - width, Math.round(point.x - width / 2)));
  const y = Math.max(0, Math.min(viewport.height - height, Math.round(point.y - height / 2)));
  await page.screenshot({
    path: path.join(outDir, name),
    clip: { x, y, width, height },
  });
  return { x, y, width, height };
}

async function run() {
  validatePreflight();
  const chromium = await loadPlaywrightChromium();
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = process.env.STRESS_OUTPUT_DIR
    ? path.resolve(process.env.STRESS_OUTPUT_DIR)
    : path.resolve("output", "viewer-stress-replay", timestamp);
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  await context.addCookies(await getAuthCookies());
  const page = await context.newPage();

  const sections = [];
  let current = makeStats();
  const reset = (name) => {
    current = makeStats();
    sections.push({ name, stats: current });
  };

  await page.addInitScript(() => {
    window.__viewerStressFrames = {
      start: performance.now(),
      last: performance.now(),
      frames: 0,
      worst: 0,
      worstSinceSample: 0,
    };
    function tick(now) {
      const tracker = window.__viewerStressFrames;
      const delta = now - tracker.last;
      tracker.last = now;
      tracker.frames += 1;
      if (delta > tracker.worst) tracker.worst = delta;
      if (delta > tracker.worstSinceSample) tracker.worstSinceSample = delta;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });

  page.on("console", async (msg) => {
    const text = msg.text();
    if (text.includes("Maximum update depth exceeded")) current.maxDepthErrors += 1;
    if (text.includes("final argument passed to useEffect changed size")) {
      current.effectDependencyWarnings += 1;
    }
    if (msg.type() === "error") {
      current.consoleErrors += 1;
      if (current.sampleErrors.length < 5) current.sampleErrors.push(text);
    }
    if (msg.type() === "warning") {
      current.consoleWarnings += 1;
      if (current.sampleWarnings.length < 5) current.sampleWarnings.push(text);
    }
    if (text.includes("[pdf:page-render-start]")) current.renderStarts += 1;
    if (text.includes("[pdf:high-fidelity-tile]")) current.highFidelityTiles += 1;
    if (
      text.includes("[pdf:sharp-render-start]") ||
      text.includes("[pdf:sharp-render-skipped]") ||
      text.includes("[pdf:sharp-render-complete]") ||
      text.includes("[pdf:sharp-swap-start]") ||
      text.includes("[pdf:sharp-swap-complete]")
    ) {
      let payload = null;
      for (const arg of msg.args()) {
        try {
          const value = await arg.jsonValue();
          if (value && typeof value === "object") payload = value;
        } catch {
          // ignore unserializable console args
        }
      }
      current.renderLifecycleEvents.push({
        at: new Date().toISOString(),
        event: text.match(/\[pdf:[^\]]+\]/)?.[0] ?? text,
        payload,
      });
    }
    if (text.includes("[pdf:sharp-render-start]")) current.sharpRenderStarts += 1;
    if (text.includes("[pdf:sharp-render-skipped]")) current.sharpRenderSkips += 1;
    if (text.includes("[pdf:sharp-render-complete]")) current.sharpRenderCompletes += 1;
    if (text.includes("[pdf:sharp-swap-start]")) current.sharpSwapStarts += 1;
    if (text.includes("[pdf:sharp-swap-complete]")) {
      current.sharpSwapCompletes += 1;
      for (const arg of msg.args()) {
        try {
          const value = await arg.jsonValue();
          if (
            value &&
            typeof value === "object" &&
            value.oldContentStayedVisible === true
          ) {
            current.sharpOldContentStayedVisible += 1;
            break;
          }
        } catch {
          // ignore unserializable console args
        }
      }
    }
    if (text.includes("[zoom:wheel]")) current.zoomWheelEvents += 1;
    if (text.includes("[zoom:apply]")) current.zoomApplyEvents += 1;
    if (text.includes("[pdf:page-render-success]")) {
      current.renderSuccesses += 1;
      let payload = null;
      for (const arg of msg.args()) {
        try {
          const value = await arg.jsonValue();
          if (value && typeof value === "object" && "pageIndex" in value) {
            payload = value;
          }
        } catch {
          // ignore unserializable console args
        }
      }
      if (payload) {
        current.renderPages.add(Number(payload.pageIndex));
        if (typeof payload.renderMs === "number") current.renderMs.push(payload.renderMs);
      }
    }
  });
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("_rsc=")) current.rscRequests += 1;
    if (url.includes("/api/walkthroughs/") && url.includes("/details")) {
      current.detailsRequests += 1;
    }
    if (url.includes("/api/floor-assets/")) current.floorAssetRequests += 1;
    if (req.method() === "POST" && url.includes("/walkthroughs/")) {
      current.serverActions += 1;
    }
  });
  page.on("requestfailed", () => {
    current.failedRequests += 1;
  });

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ([key, primary, secondary]) => {
      localStorage.setItem(
        key,
        JSON.stringify([
          { kind: "home" },
          { kind: "walkthrough", walkthroughId: secondary, name: "Warm cache tab" },
          { kind: "walkthrough", walkthroughId: primary, name: "Performance route" },
        ]),
      );
    },
    [STORAGE_KEY, PRIMARY_ID, SECONDARY_ID],
  );
  await page.goto(`${BASE_URL}/walkthroughs/${PRIMARY_ID}`, {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector('[data-testid="walkthrough-viewer"]', {
    state: "attached",
    timeout: 30_000,
  });
  await page.waitForTimeout(20_000);

  const tabButton = (id) =>
    page.locator(`[data-testid="tab-pill-walkthrough"][data-walkthrough-id="${id}"] button`).first();

  // Prime Home and the secondary viewer once. The measured sections below are cached.
  await page.locator('[data-testid="tab-pill-home"]').click();
  await page.waitForTimeout(2_000);
  await tabButton(PRIMARY_ID).click();
  await page.waitForTimeout(2_000);
  await tabButton(SECONDARY_ID).click();
  await page.waitForTimeout(4_000);
  await tabButton(PRIMARY_ID).click();
  await page.waitForTimeout(4_000);

  await page.screenshot({ path: path.join(outDir, "01-warm-primary.png") });
  const beforeState = await collectSnapshot(page);
  const pdfOpenBrowserMetrics = await collectBrowserMetrics(page);
  await clearBrowserMetrics(page);

  reset("20-cached-home-walkthrough-switches");
  for (let i = 0; i < 20; i += 1) {
    await page.locator('[data-testid="tab-pill-home"]').click();
    await page.waitForTimeout(150);
    await tabButton(PRIMARY_ID).click();
    await page.waitForTimeout(250);
  }
  await sampleDuring(page, current, 1_000);

  reset("20-cached-walkthrough-tab-switches");
  for (let i = 0; i < 20; i += 1) {
    await tabButton(SECONDARY_ID).click();
    await page.waitForTimeout(250);
    await tabButton(PRIMARY_ID).click();
    await page.waitForTimeout(250);
  }
  await sampleDuring(page, current, 1_000);
  const afterTabState = await collectSnapshot(page);
  await page.screenshot({ path: path.join(outDir, "02-after-tab-switches.png") });
  const cachedSwitchBrowserMetrics = await collectBrowserMetrics(page);

  let box = await getActiveViewerBox(page);

  reset("10s-fast-repeated-scroll");
  if (box) {
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.55);
    const sampling = sampleDuring(page, current, 10_500);
    const end = Date.now() + 10_000;
    while (Date.now() < end) {
      await page.mouse.wheel(0, 900);
      await page.waitForTimeout(40);
    }
    await sampling;
  }
  await page.screenshot({ path: path.join(outDir, "03-after-scroll.png") });

  reset("10s-diagonal-panning");
  if (box) {
    const sampling = sampleDuring(page, current, 10_500);
    const end = Date.now() + 10_000;
    while (Date.now() < end) {
      if (await dispatchViewerWheel(page, box, { deltaX: 420, deltaY: 620 })) {
        current.wheelDispatches += 1;
      } else {
        current.wheelDispatchFailures += 1;
      }
      await page.waitForTimeout(55);
    }
    await sampling;
  }
  await page.screenshot({ path: path.join(outDir, "04-after-diagonal-pan.png") });
  await resetToDefaultViewerSession(page, PRIMARY_ID);
  box = await getActiveViewerBox(page);
  await page.screenshot({ path: path.join(outDir, "04b-after-reset-before-zoom.png") });

  reset("10s-trackpad-style-zoom");
  const beforeZoom = await collectSnapshot(page);
  const zoomInkPoint = await waitForVisiblePdfInkPoint(page, 20_000);
  if (!zoomInkPoint) {
    throw new Error("Could not find visible PDF ink before zoom; refusing to run a blank zoom proof.");
  }
  if (box) {
    await page.mouse.move(zoomInkPoint.x, zoomInkPoint.y);
    const sampling = sampleDuring(page, current, 10_500);
    const end = Date.now() + 10_000;
    while (Date.now() < end) {
      if (
        await dispatchViewerWheel(page, box, {
          ctrlKey: true,
          deltaY: -240,
          clientX: zoomInkPoint.x,
          clientY: zoomInkPoint.y,
        })
      ) {
        current.wheelDispatches += 1;
      } else {
        current.wheelDispatchFailures += 1;
      }
      await page.waitForTimeout(60);
    }
    await sampling;
  }
  const afterTrackpadZoom = await collectSnapshot(page);
  await page.screenshot({ path: path.join(outDir, "05-after-trackpad-zoom.png") });

  reset("5s-high-zoom-settle");
  await page.waitForTimeout(5_000);
  await sampleDuring(page, current, 2_000);
  const afterHighZoomSettle = await collectSnapshot(page);
  await page.screenshot({ path: path.join(outDir, "05b-after-high-zoom-settle.png") });
  const highZoomInkPoint = await findVisiblePdfInkPoint(page);
  if (!highZoomInkPoint) {
    throw new Error("Could not find visible PDF ink after high zoom; screenshot proof would be blank.");
  }
  const highZoomInkClip = await screenshotAroundPoint(
    page,
    outDir,
    "05c-high-zoom-ink-proof.png",
    highZoomInkPoint,
  );

  reset("10s-zoomed-diagonal-panning");
  if (box) {
    const sampling = sampleDuring(page, current, 10_500);
    const end = Date.now() + 10_000;
    let direction = 1;
    while (Date.now() < end) {
      if (
        await dispatchViewerWheel(page, box, {
          deltaX: 520 * direction,
          deltaY: 420 * direction,
        })
      ) {
        current.wheelDispatches += 1;
      } else {
        current.wheelDispatchFailures += 1;
      }
      direction = -direction;
      await page.waitForTimeout(60);
    }
    await sampling;
  }
  const afterZoomedPan = await collectSnapshot(page);
  await page.screenshot({ path: path.join(outDir, "06-after-zoomed-pan.png") });

  reset("10s-mouse-wheel-zoom");
  if (box) {
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.55);
    const sampling = sampleDuring(page, current, 10_500);
    const end = Date.now() + 10_000;
    while (Date.now() < end) {
      if (await dispatchViewerWheel(page, box, { ctrlKey: true, deltaY: 600 })) {
        current.wheelDispatches += 1;
      } else {
        current.wheelDispatchFailures += 1;
      }
      await page.waitForTimeout(80);
    }
    await sampling;
  }
  const afterMouseZoom = await collectSnapshot(page);
  await page.screenshot({ path: path.join(outDir, "07-after-mouse-zoom.png") });
  const viewerPerfBeforeRefresh = await page.evaluate(
    () => window.__walkthroughPdfPerf ?? null,
  );

  reset("refresh-open-after-reload");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="walkthrough-viewer"]', {
    state: "attached",
    timeout: 30_000,
  });
  await page.waitForTimeout(4_000);
  await sampleDuring(page, current, 1_000);
  const afterRefresh = await collectSnapshot(page);
  const browserMetricsAfterRefresh = await collectBrowserMetrics(page);
  await page.screenshot({ path: path.join(outDir, "08-after-refresh.png") });

  const report = {
    generatedAt: new Date().toISOString(),
    route: `${BASE_URL}/walkthroughs/${PRIMARY_ID}`,
    walkthroughs: { primary: PRIMARY_ID, secondary: SECONDARY_ID },
    screenshots: fs
      .readdirSync(outDir)
      .filter((name) => name.endsWith(".png"))
      .map((name) => path.join(outDir, name)),
    sections: sections.map((section) => ({
      name: section.name,
      ...summarizeStats(section.stats),
    })),
    thresholds: {
      maxPdfOpenMs: MAX_PDF_OPEN_MS,
      maxCachedTabSwitchMs: MAX_CACHED_TAB_SWITCH_MS,
    },
    browserMetrics: {
      pdfOpen: {
        summary: summarizeBrowserMetrics(pdfOpenBrowserMetrics),
        metrics: pdfOpenBrowserMetrics,
      },
      cachedBeforeRefresh: {
        summary: summarizeBrowserMetrics(cachedSwitchBrowserMetrics),
        metrics: cachedSwitchBrowserMetrics,
      },
      afterRefresh: {
        summary: summarizeBrowserMetrics(browserMetricsAfterRefresh),
        metrics: browserMetricsAfterRefresh,
      },
    },
    viewerPerfSummary: summarizeViewerPerf(viewerPerfBeforeRefresh),
    state: {
      before: beforeState,
      afterTabs: afterTabState,
      beforeZoom,
      afterTrackpadZoom,
      afterHighZoomSettle,
      afterZoomedPan,
      afterMouseZoom,
      afterRefresh,
      tabStatePreserved:
        beforeState.zoomText === afterTabState.zoomText &&
        beforeState.activeTool === afterTabState.activeTool &&
        beforeState.activeTab === afterTabState.activeTab &&
        beforeState.scrollLeft === afterTabState.scrollLeft &&
        beforeState.scrollTop === afterTabState.scrollTop,
      trackpadZoomScrollJump: {
        left: afterTrackpadZoom.scrollLeft - beforeZoom.scrollLeft,
        top: afterTrackpadZoom.scrollTop - beforeZoom.scrollTop,
      },
      mouseZoomScrollJump: {
        left: afterMouseZoom.scrollLeft - afterTrackpadZoom.scrollLeft,
        top: afterMouseZoom.scrollTop - afterTrackpadZoom.scrollTop,
      },
      screenshotProof: {
        zoomInkPoint,
        highZoomInkPoint,
        highZoomInkClip,
      },
      zoomChanged:
        beforeZoom.zoomText !== afterTrackpadZoom.zoomText ||
        afterTrackpadZoom.zoomText !== afterMouseZoom.zoomText ||
        beforeZoom.zoomLayerTransform !== afterTrackpadZoom.zoomLayerTransform ||
        afterTrackpadZoom.zoomLayerTransform !== afterMouseZoom.zoomLayerTransform,
    },
  };
  fs.writeFileSync(path.join(outDir, "metrics.json"), `${JSON.stringify(report, null, 2)}\n`);
  await browser.close();
  assertStressThresholds(report);
  console.log(JSON.stringify(report, null, 2));
}

run().catch((err) => {
  if (err instanceof StressPreflightError) {
    console.error(`[viewer-stress-replay] ${err.message}`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
