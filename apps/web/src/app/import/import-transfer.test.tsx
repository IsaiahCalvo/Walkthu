// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ImportTransfer } from "./import-transfer";

const mocks = vi.hoisted(() => ({ replace: vi.fn(), plot: vi.fn() }));
const router = { replace: mocks.replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/suite/import-walkthrough", () => ({ importPlotWalkthrough: mocks.plot, importSuiteWalkthrough: vi.fn() }));

const project = "00000000-0000-4000-8000-000000000001";
const show = (jobId: string) => render(<ImportTransfer projectId={project} transferId="" plotJobId={jobId} userId="u1" />);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("opens the new document by itself when everything came across", async () => {
  mocks.plot.mockResolvedValue("walk");
  show("00000000-0000-4000-8000-000000000002");
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/walkthroughs/walk"));
});

it("says what was left out before the document opens (#743)", async () => {
  mocks.plot.mockImplementation(async (_project, _job, _user, hear: (text: string) => void) => {
    hear("The import left out 1 mark.");
    return "walk";
  });
  show("00000000-0000-4000-8000-000000000003");
  expect(await screen.findByText("The import left out 1 mark.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open document" }).getAttribute("href")).toBe("/walkthroughs/walk");
  expect(mocks.replace).not.toHaveBeenCalled();
});
