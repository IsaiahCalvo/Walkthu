import { describe, expect, it, vi } from "vitest";
import {
  createPdfPageGeometryCache,
  createPdfPageGeometryScheduler,
  loadPdfPageGeometry,
} from "./pdf-page-geometry";

describe("PDF page geometry loading", () => {
  it("reads all remaining page sizes without rasterizing them", async () => {
    const render = vi.fn();
    const getPage = vi.fn(async (pageNumber: number) => ({
      getViewport: ({ scale }: { scale: number }) => ({
        width: pageNumber * 100 * scale,
        height: pageNumber * 50 * scale,
      }),
      render,
    }));

    const result = await loadPdfPageGeometry({
      document: { numPages: 36, getPage },
      isStale: () => false,
    });

    expect(getPage).toHaveBeenCalledTimes(35);
    expect(getPage.mock.calls.map(([pageNumber]) => pageNumber)).toEqual(
      Array.from({ length: 35 }, (_, index) => index + 2),
    );
    expect(result).toMatchObject({ complete: true, exact: true, stale: false });
    expect(result.sizes[19]).toEqual({
      width: 2000 * (96 / 72),
      height: 1000 * (96 / 72),
    });
    expect(render).not.toHaveBeenCalled();
  });

  it("stops stale document work before publishing another page size", async () => {
    let resolvePage!: (page: {
      getViewport: (input: { scale: number }) => { width: number; height: number };
    }) => void;
    let stale = false;
    const getPage = vi.fn(
      () =>
        new Promise<{
          getViewport: (input: { scale: number }) => {
            width: number;
            height: number;
          };
        }>((resolve) => {
          resolvePage = resolve;
        }),
    );

    const pending = loadPdfPageGeometry({
      document: { numPages: 2, getPage },
      isStale: () => stale,
    });
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledTimes(1));
    stale = true;
    resolvePage({
      getViewport: () => ({ width: 800, height: 600 }),
    });

    await expect(pending).resolves.toMatchObject({
      sizes: {},
      complete: false,
      exact: false,
      stale: true,
    });
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it("evicts a failed page proxy so a later preparation can recover", async () => {
    const cache = createPdfPageGeometryCache();
    const getPage = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient proxy failure"))
      .mockResolvedValue({
        getViewport: () => ({ width: 800, height: 1200 }),
      });
    const document = { numPages: 1, getPage };

    await expect(
      loadPdfPageGeometry({
        document,
        isStale: () => false,
        firstPageIndex: 0,
        cache,
      }),
    ).resolves.toMatchObject({
      sizes: {},
      complete: true,
      exact: false,
      failedPageIndices: [0],
    });
    await expect(
      loadPdfPageGeometry({
        document,
        isStale: () => false,
        firstPageIndex: 0,
        cache,
      }),
    ).resolves.toMatchObject({
      sizes: { 0: { width: 800, height: 1200 } },
      complete: true,
      exact: true,
      failedPageIndices: [],
    });
    expect(getPage).toHaveBeenCalledTimes(2);
  });

  it("bounds parallel proxy work and yields between background batches", async () => {
    const releases: Array<() => void> = [];
    let activeLoads = 0;
    let maxActiveLoads = 0;
    const getPage = vi.fn(
      (pageNumber: number) =>
        new Promise<{
          getViewport: () => { width: number; height: number };
        }>((resolve) => {
          activeLoads += 1;
          maxActiveLoads = Math.max(maxActiveLoads, activeLoads);
          releases.push(() => {
            activeLoads -= 1;
            resolve({
              getViewport: () => ({
                width: pageNumber * 100,
                height: pageNumber * 150,
              }),
            });
          });
        }),
    );
    const yieldResolvers: Array<() => void> = [];
    const yieldBetweenBatches = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          yieldResolvers.push(resolve);
        }),
    );

    const pending = loadPdfPageGeometry({
      document: { numPages: 6, getPage },
      isStale: () => false,
      firstPageIndex: 0,
      concurrency: 2,
      yieldBetweenBatches,
    });

    await vi.waitFor(() => expect(getPage).toHaveBeenCalledTimes(2));
    expect(maxActiveLoads).toBe(2);
    releases.splice(0, 2).forEach((release) => release());
    await vi.waitFor(() => expect(yieldBetweenBatches).toHaveBeenCalledTimes(1));
    expect(getPage).toHaveBeenCalledTimes(2);

    yieldResolvers.shift()?.();
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledTimes(4));
    releases.splice(0, 2).forEach((release) => release());
    await vi.waitFor(() => expect(yieldBetweenBatches).toHaveBeenCalledTimes(2));

    yieldResolvers.shift()?.();
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledTimes(6));
    releases.splice(0, 2).forEach((release) => release());

    await expect(pending).resolves.toMatchObject({
      sizes: { 5: { width: 600, height: 900 } },
      complete: true,
      exact: true,
    });
    expect(maxActiveLoads).toBe(2);
  });

  it("shares one concurrency bound across overlapping background and jump work", async () => {
    const releases: Array<() => void> = [];
    let activeLoads = 0;
    let maxActiveLoads = 0;
    const getPage = vi.fn(
      (pageNumber: number) =>
        new Promise<{
          getViewport: () => { width: number; height: number };
        }>((resolve) => {
          activeLoads += 1;
          maxActiveLoads = Math.max(maxActiveLoads, activeLoads);
          releases.push(() => {
            activeLoads -= 1;
            resolve({
              getViewport: () => ({
                width: pageNumber * 100,
                height: pageNumber * 150,
              }),
            });
          });
        }),
    );
    const document = { numPages: 8, getPage };
    const cache = createPdfPageGeometryCache({ maxConcurrency: 2 });

    const background = loadPdfPageGeometry({
      document,
      isStale: () => false,
      firstPageIndex: 0,
      lastPageIndex: 3,
      cache,
    });
    const jump = loadPdfPageGeometry({
      document,
      isStale: () => false,
      firstPageIndex: 4,
      lastPageIndex: 7,
      cache,
    });

    await vi.waitFor(() => expect(getPage).toHaveBeenCalledTimes(2));
    for (const expectedCalls of [4, 6, 8]) {
      releases.splice(0).forEach((release) => release());
      await vi.waitFor(() =>
        expect(getPage).toHaveBeenCalledTimes(expectedCalls),
      );
      expect(activeLoads).toBeLessThanOrEqual(2);
    }
    releases.splice(0).forEach((release) => release());

    await expect(Promise.all([background, jump])).resolves.toEqual([
      expect.objectContaining({ complete: true, exact: true }),
      expect.objectContaining({ complete: true, exact: true }),
    ]);
    expect(maxActiveLoads).toBe(2);
  });

  it("enforces one aggregate concurrency bound across many documents", async () => {
    const scheduler = createPdfPageGeometryScheduler({ concurrency: 2 });
    const releases: Array<() => void> = [];
    let activeLoads = 0;
    let maxActiveLoads = 0;
    let startedLoads = 0;

    const pending = Array.from({ length: 6 }, (_, documentIndex) => {
      const getPage = vi.fn(
        () =>
          new Promise<{
            getViewport: () => { width: number; height: number };
          }>((resolve) => {
            startedLoads += 1;
            activeLoads += 1;
            maxActiveLoads = Math.max(maxActiveLoads, activeLoads);
            releases.push(() => {
              activeLoads -= 1;
              resolve({
                getViewport: () => ({
                  width: 800 + documentIndex,
                  height: 1_200,
                }),
              });
            });
          }),
      );
      return loadPdfPageGeometry({
        document: { numPages: 1, getPage },
        isStale: () => false,
        firstPageIndex: 0,
        cache: createPdfPageGeometryCache({ scheduler }),
        priority: "background",
      });
    });

    await vi.waitFor(() => expect(startedLoads).toBe(2));
    while (startedLoads < 6) {
      const startedBeforeRelease = startedLoads;
      releases.splice(0).forEach((release) => release());
      await vi.waitFor(() =>
        expect(startedLoads).toBeGreaterThan(startedBeforeRelease),
      );
      expect(activeLoads).toBeLessThanOrEqual(2);
    }
    releases.splice(0).forEach((release) => release());

    await expect(Promise.all(pending)).resolves.toHaveLength(6);
    expect(maxActiveLoads).toBe(2);
  });

  it("starts foreground geometry before queued background documents", async () => {
    const scheduler = createPdfPageGeometryScheduler({ concurrency: 1 });
    const events: string[] = [];
    const releases: Array<() => void> = [];
    const load = (label: string, priority: "foreground" | "background") =>
      loadPdfPageGeometry({
        document: {
          numPages: 1,
          getPage: () =>
            new Promise<{
              getViewport: () => { width: number; height: number };
            }>((resolve) => {
              events.push(label);
              releases.push(() =>
                resolve({
                  getViewport: () => ({ width: 800, height: 1_200 }),
                }),
              );
            }),
        },
        isStale: () => false,
        firstPageIndex: 0,
        cache: createPdfPageGeometryCache({ scheduler }),
        priority,
      });

    const firstBackground = load("background-1", "background");
    const secondBackground = load("background-2", "background");
    await vi.waitFor(() => expect(events).toEqual(["background-1"]));
    const foreground = load("foreground", "foreground");

    releases.shift()?.();
    await vi.waitFor(() =>
      expect(events).toEqual(["background-1", "foreground"]),
    );
    releases.shift()?.();
    await vi.waitFor(() =>
      expect(events).toEqual(["background-1", "foreground", "background-2"]),
    );
    releases.shift()?.();

    await expect(
      Promise.all([firstBackground, secondBackground, foreground]),
    ).resolves.toHaveLength(3);
  });

  it("promotes a cached queued background page when foreground geometry needs it", async () => {
    const scheduler = createPdfPageGeometryScheduler({ concurrency: 1 });
    const events: string[] = [];
    const releases = new Map<string, () => void>();
    const load = (
      label: string,
      cache = createPdfPageGeometryCache({ scheduler }),
      priority: "foreground" | "background" = "background",
    ) =>
      loadPdfPageGeometry({
        document: {
          numPages: 1,
          getPage: vi.fn(
            () =>
              new Promise<{
                getViewport: () => { width: number; height: number };
              }>((resolve) => {
                events.push(label);
                releases.set(label, () =>
                  resolve({
                    getViewport: () => ({ width: 800, height: 1_200 }),
                  }),
                );
              }),
          ),
        },
        isStale: () => false,
        firstPageIndex: 0,
        cache,
        priority,
      });

    const blocker = load("blocker");
    const unrelatedBefore = load("unrelated-before");
    const targetCache = createPdfPageGeometryCache({ scheduler });
    const targetDocument = {
      numPages: 1,
      getPage: vi.fn(
        () =>
          new Promise<{
            getViewport: () => { width: number; height: number };
          }>((resolve) => {
            events.push("target");
            releases.set("target", () =>
              resolve({
                getViewport: () => ({ width: 900, height: 1_300 }),
              }),
            );
          }),
      ),
    };
    const targetBackground = loadPdfPageGeometry({
      document: targetDocument,
      isStale: () => false,
      firstPageIndex: 0,
      cache: targetCache,
      priority: "background",
    });
    const unrelatedAfter = load("unrelated-after");
    await vi.waitFor(() => expect(events).toEqual(["blocker"]));

    const targetForeground = loadPdfPageGeometry({
      document: targetDocument,
      isStale: () => false,
      firstPageIndex: 0,
      cache: targetCache,
      priority: "foreground",
    });
    releases.get("blocker")?.();

    await vi.waitFor(() => expect(events).toEqual(["blocker", "target"]));
    releases.get("target")?.();
    await expect(
      Promise.all([targetBackground, targetForeground]),
    ).resolves.toEqual([
      expect.objectContaining({ complete: true, exact: true }),
      expect.objectContaining({ complete: true, exact: true }),
    ]);
    expect(targetDocument.getPage).toHaveBeenCalledTimes(1);

    await vi.waitFor(() =>
      expect(events).toEqual(["blocker", "target", "unrelated-before"]),
    );
    releases.get("unrelated-before")?.();
    await vi.waitFor(() =>
      expect(events).toEqual([
        "blocker",
        "target",
        "unrelated-before",
        "unrelated-after",
      ]),
    );
    releases.get("unrelated-after")?.();
    await expect(
      Promise.all([blocker, unrelatedBefore, unrelatedAfter]),
    ).resolves.toHaveLength(3);
  });

  it("dedupes foreground geometry onto an already-running background page", async () => {
    const scheduler = createPdfPageGeometryScheduler({ concurrency: 1 });
    const cache = createPdfPageGeometryCache({ scheduler });
    let release!: () => void;
    const getPage = vi.fn(
      () =>
        new Promise<{
          getViewport: () => { width: number; height: number };
        }>((resolve) => {
          release = () =>
            resolve({ getViewport: () => ({ width: 800, height: 1_200 }) });
        }),
    );
    const document = { numPages: 1, getPage };
    const background = loadPdfPageGeometry({
      document,
      isStale: () => false,
      firstPageIndex: 0,
      cache,
      priority: "background",
    });
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledTimes(1));

    const foreground = loadPdfPageGeometry({
      document,
      isStale: () => false,
      firstPageIndex: 0,
      cache,
      priority: "foreground",
    });
    await Promise.resolve();
    expect(getPage).toHaveBeenCalledTimes(1);

    release();
    await expect(Promise.all([background, foreground])).resolves.toEqual([
      expect.objectContaining({ complete: true, exact: true }),
      expect.objectContaining({ complete: true, exact: true }),
    ]);
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it("skips queued background reads after their retained viewer becomes inactive", async () => {
    const scheduler = createPdfPageGeometryScheduler({ concurrency: 1 });
    let releaseActive!: () => void;
    const activeGetPage = vi.fn(
      () =>
        new Promise<{
          getViewport: () => { width: number; height: number };
        }>((resolve) => {
          releaseActive = () =>
            resolve({ getViewport: () => ({ width: 800, height: 1_200 }) });
        }),
    );
    const inactiveGetPage = vi.fn(async () => ({
      getViewport: () => ({ width: 800, height: 1_200 }),
    }));
    let inactive = false;

    const activeLoad = loadPdfPageGeometry({
      document: { numPages: 1, getPage: activeGetPage },
      isStale: () => false,
      firstPageIndex: 0,
      cache: createPdfPageGeometryCache({ scheduler }),
      priority: "background",
    });
    const retainedLoad = loadPdfPageGeometry({
      document: { numPages: 1, getPage: inactiveGetPage },
      isStale: () => inactive,
      firstPageIndex: 0,
      cache: createPdfPageGeometryCache({ scheduler }),
      priority: "background",
    });
    await vi.waitFor(() => expect(activeGetPage).toHaveBeenCalledTimes(1));

    inactive = true;
    releaseActive();

    await expect(activeLoad).resolves.toMatchObject({ complete: true });
    await expect(retainedLoad).resolves.toMatchObject({ complete: false });
    expect(inactiveGetPage).not.toHaveBeenCalled();
  });

  it("retains the global slot until an aborted proxy read actually settles", async () => {
    const scheduler = createPdfPageGeometryScheduler({ concurrency: 1 });
    const controller = new AbortController();
    let releaseAbortedProxy!: () => void;
    const abortedGetPage = vi.fn(
      () =>
        new Promise<{
          getViewport: () => { width: number; height: number };
        }>((resolve) => {
          releaseAbortedProxy = () =>
            resolve({ getViewport: () => ({ width: 800, height: 1_200 }) });
        }),
    );
    let releaseCurrentProxy!: () => void;
    const currentGetPage = vi.fn(
      () =>
        new Promise<{
          getViewport: () => { width: number; height: number };
        }>((resolve) => {
          releaseCurrentProxy = () =>
            resolve({ getViewport: () => ({ width: 900, height: 1_300 }) });
        }),
    );

    const abortedLoad = loadPdfPageGeometry({
      document: { numPages: 1, getPage: abortedGetPage },
      isStale: () => controller.signal.aborted,
      firstPageIndex: 0,
      cache: createPdfPageGeometryCache({ scheduler }),
      signal: controller.signal,
      priority: "background",
    });
    await vi.waitFor(() => expect(abortedGetPage).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(abortedLoad).resolves.toMatchObject({ complete: false });

    const currentLoad = loadPdfPageGeometry({
      document: { numPages: 1, getPage: currentGetPage },
      isStale: () => false,
      firstPageIndex: 0,
      cache: createPdfPageGeometryCache({ scheduler }),
      priority: "foreground",
    });
    await Promise.resolve();
    expect(currentGetPage).not.toHaveBeenCalled();

    releaseAbortedProxy();
    await vi.waitFor(() => expect(currentGetPage).toHaveBeenCalledTimes(1));
    releaseCurrentProxy();
    await expect(currentLoad).resolves.toMatchObject({
      complete: true,
      exact: true,
    });
  });

  it("does not start queued proxy reads after their document becomes stale", async () => {
    let current = true;
    let releaseFirst!: () => void;
    const getPage = vi.fn(
      () =>
        new Promise<{
          getViewport: () => { width: number; height: number };
        }>((resolve) => {
          releaseFirst = () =>
            resolve({ getViewport: () => ({ width: 800, height: 1200 }) });
        }),
    );
    const cache = createPdfPageGeometryCache({
      maxConcurrency: 1,
      isCurrent: () => current,
    });
    const pending = loadPdfPageGeometry({
      document: { numPages: 4, getPage },
      isStale: () => !current,
      firstPageIndex: 0,
      cache,
    });
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledTimes(1));

    current = false;
    releaseFirst();

    await expect(pending).resolves.toMatchObject({
      complete: false,
      exact: false,
      stale: true,
    });
    expect(getPage).toHaveBeenCalledTimes(1);
  });
});
