// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotesEngineFactory } from "@walkthrough/notes-engine";

let factory: NotesEngineFactory;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  delete window.WalkthruNotesEngine;
  factory = { create: vi.fn(), canImportLegacy: vi.fn(() => true) };
});

afterEach(() => {
  document.querySelectorAll("[data-notes-runtime]").forEach((element) => element.remove());
  delete window.WalkthruNotesEngine;
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
});

const scripts = () => document.querySelectorAll<HTMLScriptElement>('script[data-notes-runtime="script"]');
const styles = () => document.querySelectorAll<HTMLLinkElement>('link[data-notes-runtime="styles"]');

describe("Notes runtime loading", () => {
  it("shares concurrent requests and waits for both the script and stylesheet before returning the factory", async () => {
    const { loadNotesEngine } = await import("./load-notes-engine");
    const first = loadNotesEngine(), second = loadNotesEngine();
    expect(first).toBe(second);
    expect(scripts()).toHaveLength(1);
    expect(styles()).toHaveLength(1);
    let resolved = false;
    void first.then(() => { resolved = true; });
    window.WalkthruNotesEngine = factory;
    scripts()[0].dispatchEvent(new Event("load"));
    await Promise.resolve();
    expect(resolved).toBe(false);
    styles()[0].dispatchEvent(new Event("load"));
    await expect(first).resolves.toBe(factory);
    await expect(second).resolves.toBe(factory);
    await expect(loadNotesEngine()).resolves.toBe(factory);
    expect(scripts()).toHaveLength(1);
    expect(styles()).toHaveLength(1);
  });

  it("retries stylesheet failure after a successful module without depending on module reevaluation", async () => {
    const { loadNotesEngine } = await import("./load-notes-engine");
    const opening = loadNotesEngine();
    const rejected = expect(opening).rejects.toThrow("Couldn't load the Notes editor");
    window.WalkthruNotesEngine = factory;
    scripts()[0].dispatchEvent(new Event("load"));
    styles()[0].dispatchEvent(new Event("error"));
    await rejected;
    expect(styles()).toHaveLength(0);
    expect(window.WalkthruNotesEngine).toBe(factory);
    const loadedScripts = scripts().length;

    const retry = loadNotesEngine(), concurrentRetry = loadNotesEngine();
    expect(retry).toBe(concurrentRetry);
    expect(styles()).toHaveLength(1);
    expect(scripts()).toHaveLength(loadedScripts);
    let resolved = false;
    void retry.then(() => { resolved = true; });
    await Promise.resolve();
    expect(resolved).toBe(false);
    styles()[0].dispatchEvent(new Event("load"));
    await expect(retry).resolves.toBe(factory);
    await expect(concurrentRetry).resolves.toBe(factory);
    expect(styles()).toHaveLength(1);
    expect(scripts()).toHaveLength(loadedScripts);
  });

  it("shares retries after a script failure and removes failed runtime elements", async () => {
    const { loadNotesEngine } = await import("./load-notes-engine");
    const opening = loadNotesEngine();
    const rejected = expect(opening).rejects.toThrow("Your notes are unchanged");
    scripts()[0].dispatchEvent(new Event("error"));
    await rejected;
    expect(scripts()).toHaveLength(0);
    expect(styles()).toHaveLength(0);
    const retry = loadNotesEngine(), concurrentRetry = loadNotesEngine();
    expect(retry).toBe(concurrentRetry);
    expect(scripts()).toHaveLength(1);
    expect(styles()).toHaveLength(1);
    window.WalkthruNotesEngine = factory;
    styles()[0].dispatchEvent(new Event("load"));
    scripts()[0].dispatchEvent(new Event("load"));
    await expect(retry).resolves.toBe(factory);
    await expect(concurrentRetry).resolves.toBe(factory);
  });
});
