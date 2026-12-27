// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/auth";
import { SuiteImportRoute } from "./pages";

const importPlot = vi.hoisted(() => vi.fn());
vi.mock("@/lib/suite/import-walkthrough", () => ({ importPlotWalkthrough: importPlot, importSuiteWalkthrough: vi.fn() }));

const project = "00000000-0000-4000-8000-000000000001";
const plotJob = "00000000-0000-4000-8000-000000000002";
const link = `/import?project=${project}&plotJob=${plotJob}`;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

it("imports a Plot drawing from the browser's /import route and opens the new document", async () => {
  importPlot.mockResolvedValue("new-document");
  window.history.replaceState(null, "", link);
  render(<SuiteImportRoute user={{ id: "owner", isGuest: false } as CurrentUser} bootstrapped />);
  await waitFor(() => expect(window.location.pathname).toBe("/walkthroughs/new-document"));
  expect(importPlot).toHaveBeenCalledExactlyOnceWith(project, plotJob, "owner", expect.any(Function), expect.any(Function));
});

it("fetches the current save when a Plot job is imported again", async () => {
  importPlot.mockClear();
  const firstId = "00000000-0000-4000-8000-000000000003";
  const secondId = "00000000-0000-4000-8000-000000000004";
  importPlot.mockResolvedValueOnce(firstId).mockResolvedValueOnce(secondId);
  const owner = { id: "owner", isGuest: false } as CurrentUser;
  window.history.replaceState(null, "", link);
  const first = render(<SuiteImportRoute user={owner} bootstrapped />);
  await waitFor(() => expect(window.location.pathname).toBe(`/walkthroughs/${firstId}`));
  first.unmount();

  window.history.replaceState(null, "", link);
  render(<SuiteImportRoute user={owner} bootstrapped />);
  await waitFor(() => expect(window.location.pathname).toBe(`/walkthroughs/${secondId}`));
  expect(importPlot).toHaveBeenCalledTimes(2);
});

it("keeps the Plot source when the browser redirects to sign-in", () => {
  window.history.replaceState(null, "", link);
  render(<SuiteImportRoute user={null} bootstrapped />);
  expect(window.location.pathname).toBe("/auth");
  expect(new URLSearchParams(window.location.search).get("next")).toBe(link);
});
