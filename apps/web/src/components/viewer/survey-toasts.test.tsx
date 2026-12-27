// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dismissToast, showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import { SurveyToasts, ToastsShownAboveProvider } from "./survey-toasts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("keeps a toast up when it is asked to, changes its words in place, and takes it down by id", () => {
  render(<SurveyToasts />);
  act(() => { showToast("Adding page 1 of 2…", "info", { id: "job", duration: 0 }); });
  act(() => { vi.advanceTimersByTime(20_000); });
  act(() => { showToast("Adding page 2 of 2…", "info", { id: "job", duration: 0 }); });
  expect(screen.queryByText("Adding page 1 of 2…")).toBeNull();
  expect(screen.getByText("Adding page 2 of 2…")).toBeInTheDocument();
  act(() => dismissToast("job"));
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.queryByText("Adding page 2 of 2…")).toBeNull();
});

it("shows a toast for its own time", () => {
  render(<SurveyToasts />);
  act(() => { showToast("Your plan is full.", "info", { duration: 10_000 }); });
  act(() => { vi.advanceTimersByTime(9000); });
  expect(screen.getByText("Your plan is full.")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1500); });
  act(() => { vi.advanceTimersByTime(500); });
  expect(screen.queryByText("Your plan is full.")).toBeNull();
});

it("shows each toast once when a place above shows them already", () => {
  render(<><SurveyToasts /><ToastsShownAboveProvider value><SurveyToasts /></ToastsShownAboveProvider></>);
  act(() => { showToast("Once", "info"); });
  expect(screen.getAllByText("Once")).toHaveLength(1);
});
