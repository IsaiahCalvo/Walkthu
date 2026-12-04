import { afterEach, expect, it, vi } from "vitest";
import { createPdfPreviewCompletion } from "./pdfPreviewCompletion";

afterEach(() => vi.useRealTimers());

it("delivers one preview and ignores duplicate messages and a later timeout", () => {
  vi.useFakeTimers();
  const ready = vi.fn(() => {
    expect(vi.getTimerCount()).toBe(0);
  });
  const error = vi.fn();
  const attempt = createPdfPreviewCompletion(ready, error);

  attempt.ready("first JPEG");
  attempt.ready("duplicate JPEG");
  vi.advanceTimersByTime(30_000);
  attempt.error();

  expect(ready).toHaveBeenCalledExactlyOnceWith("first JPEG");
  expect(error).not.toHaveBeenCalled();
});

it("reports a timeout once and ignores a preview arriving after it", () => {
  vi.useFakeTimers();
  const ready = vi.fn();
  const error = vi.fn();
  const attempt = createPdfPreviewCompletion(ready, error);

  vi.advanceTimersByTime(30_000);
  attempt.ready("late JPEG");
  attempt.error();

  expect(ready).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledOnce();
});
