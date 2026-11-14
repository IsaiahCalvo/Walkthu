// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  publishMarkups,
  registerMarkupsLoader,
  requestAllMarkups,
  resetMarkupsStore,
  setMarkupPageSize,
} from "./markups-store";
import { renderHook, act } from "@testing-library/react";
import { useMarkupsSnapshot } from "./markups-store";

describe("markups store", () => {
  afterEach(() => resetMarkupsStore());

  it("hands published marks, selection and page sizes to readers", () => {
    const { result } = renderHook(() => useMarkupsSnapshot("w"));
    const byPage = { "f:0": [] };
    const selected = new Set(["a"]);
    act(() => {
      publishMarkups("w", byPage, selected);
      setMarkupPageSize("f:0", { width: 612, height: 792 });
    });
    expect(result.current.annotationsByPage).toBe(byPage);
    expect(result.current.selectedIds).toBe(selected);
    expect(result.current.pageSizes.get("f:0")).toEqual({ width: 612, height: 792 });
  });

  it("loads every sheet once, waiting for the loader if asked early", async () => {
    const loader = vi.fn(async () => {});
    requestAllMarkups("w");
    expect(loader).not.toHaveBeenCalled();
    const { result } = renderHook(() => useMarkupsSnapshot("w"));
    await act(async () => {
      registerMarkupsLoader("w", loader);
    });
    expect(loader).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("ready");
    requestAllMarkups("w");
    expect(loader).toHaveBeenCalledOnce();
  });

  it("can retry after a failed load", async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    registerMarkupsLoader("w", loader);
    const { result } = renderHook(() => useMarkupsSnapshot("w"));
    await act(async () => requestAllMarkups("w"));
    expect(result.current.status).toBe("error");
    await act(async () => requestAllMarkups("w"));
    expect(result.current.status).toBe("ready");
  });
});
