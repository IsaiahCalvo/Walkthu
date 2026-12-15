// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadCachedPdfBytesWithin = vi.fn();
const storePdfBytes = vi.fn();

vi.mock("@/lib/device-cache/pdf-byte-cache", () => ({
  loadCachedPdfBytesWithin: (...args: unknown[]) => loadCachedPdfBytesWithin(...args),
  storePdfBytes: (...args: unknown[]) => storePdfBytes(...args),
}));

import { usePdfDeviceSource } from "./use-pdf-device-source";

const key = { assetId: "asset-1", storagePath: "w/floor.pdf" };

beforeEach(() => {
  loadCachedPdfBytesWithin.mockReset();
  storePdfBytes.mockReset();
  storePdfBytes.mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("usePdfDeviceSource", () => {
  it("opens from device bytes when this device has them", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70, 45]);
    loadCachedPdfBytesWithin.mockResolvedValue(bytes);
    const { result } = renderHook(() => usePdfDeviceSource("/signed.pdf", key));

    expect(result.current.source).toBe("pending");
    expect(result.current.documentFile).toBeNull();
    await waitFor(() => expect(result.current.source).toBe("device"));
    const file = result.current.documentFile as { data: Uint8Array };
    expect(Array.from(file.data)).toEqual(Array.from(bytes));
    expect(file.data).not.toBe(bytes);

    vi.useFakeTimers();
    act(() => {
      result.current.rememberDocument({ getData: async () => bytes });
      vi.advanceTimersByTime(5_000);
    });
    expect(storePdfBytes).not.toHaveBeenCalled();
  });

  it("bypasses a failed device copy for both the primary and fallback link", async () => {
    loadCachedPdfBytesWithin.mockResolvedValue(new Uint8Array([1, 2]));
    const { result, rerender } = renderHook(
      ({ file, failed }) => usePdfDeviceSource(file, key, failed),
      { initialProps: { file: "/signed.pdf", failed: false } },
    );
    await waitFor(() => expect(result.current.source).toBe("device"));
    rerender({ file: "/signed.pdf", failed: true });
    expect(result.current.documentFile).toBe("/signed.pdf");
    rerender({ file: "/fallback.pdf", failed: true });
    expect(result.current.documentFile).toBe("/fallback.pdf");
    expect(loadCachedPdfBytesWithin).toHaveBeenCalledTimes(1);
  });

  it("streams from the link on a miss and keeps the bytes afterwards", async () => {
    loadCachedPdfBytesWithin.mockResolvedValue(null);
    const { result } = renderHook(() => usePdfDeviceSource("/signed.pdf", key));
    await waitFor(() => expect(result.current.source).toBe("network"));
    expect(result.current.documentFile).toBe("/signed.pdf");

    const bytes = new Uint8Array([1, 2, 3]);
    vi.useFakeTimers();
    act(() => {
      result.current.rememberDocument({ getData: async () => bytes });
    });
    expect(storePdfBytes).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    vi.useRealTimers();
    await waitFor(() => expect(storePdfBytes).toHaveBeenCalledWith(key, bytes));
  });

  it("goes straight to the link without a cache key", () => {
    const { result } = renderHook(() => usePdfDeviceSource("/signed.pdf", null));
    expect(result.current.source).toBe("network");
    expect(result.current.documentFile).toBe("/signed.pdf");
    expect(loadCachedPdfBytesWithin).not.toHaveBeenCalled();
  });
});
