// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

import { DARK_PAGES_KEY, THIN_LINES_KEY, usePageLook, type PageLookStorage } from "./pageLook";

function memory(saved: Record<string, string>, hold?: Promise<void>) {
  const values = new Map(Object.entries(saved));
  const storage: PageLookStorage = {
    // What was saved when the read began, however long the read takes.
    getItem: async key => { const value = values.get(key) ?? null; await hold; return value; },
    setItem: async (key, value) => { values.set(key, value); },
  };
  return { values, storage };
}

it("opens with the looks saved on this phone and saves each change", async () => {
  const { values, storage } = memory({ [DARK_PAGES_KEY]: "1", [THIN_LINES_KEY]: "medium" });
  const { result } = renderHook(() => usePageLook(storage));
  expect(result.current.darkPages).toBe(false);
  await waitFor(() => expect(result.current.darkPages).toBe(true));
  expect(result.current.thinLines).toBe("medium");
  act(() => result.current.setDarkPages(false));
  act(() => result.current.setThinLines("thin"));
  expect([result.current.darkPages, result.current.thinLines]).toEqual([false, "thin"]);
  await waitFor(() => expect(values.get(THIN_LINES_KEY)).toBe("thin"));
  expect(values.get(DARK_PAGES_KEY)).toBe("0");
});

it("keeps a pick made before the saved looks are read, and still reads the other", async () => {
  let release = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  const { storage } = memory({ [DARK_PAGES_KEY]: "0", [THIN_LINES_KEY]: "thick" }, hold);
  const { result } = renderHook(() => usePageLook(storage));
  act(() => result.current.setDarkPages(true));
  await act(async () => { release(); await hold; });
  await waitFor(() => expect(result.current.thinLines).toBe("thick"));
  expect(result.current.darkPages).toBe(true);
});
