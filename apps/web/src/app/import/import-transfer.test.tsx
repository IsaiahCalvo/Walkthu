// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BadJobFile } from "@/lib/suite/bad-job-file";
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

it("at the plan's limit shows the plans and the way Home, not Try again", async () => {
  mocks.plot.mockRejectedValue(new Error("Free accounts are limited to 2 active documents. Upgrade to Pro for unlimited documents."));
  show("00000000-0000-4000-8000-000000000004");
  expect(await screen.findByText(/^Free accounts are limited to 2/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "See plans" }).getAttribute("href")).toBe("/?section=settings&tab=subscription");
  expect(screen.getByRole("link", { name: "Go to Home" }).getAttribute("href")).toBe("/");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

it("keeps the job while the plans are open in a new tab, then tries again", async () => {
  mocks.plot.mockRejectedValueOnce(new Error("Free accounts are limited to 2 active documents. Upgrade to Pro for unlimited documents.")).mockResolvedValue("walk");
  show("00000000-0000-4000-8000-000000000009");
  const plans = await screen.findByRole("link", { name: "See plans" });
  expect(plans.getAttribute("target")).toBe("_blank");
  fireEvent.click(plans);
  expect(screen.getByText("Nothing was added yet. Once you have a plan, press Try again.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
});

it("offers Try again and the way Home when the import fails", async () => {
  mocks.plot.mockRejectedValueOnce(new Error("Could not name the first sheet.")).mockResolvedValue("walk");
  show("00000000-0000-4000-8000-000000000005");
  expect(await screen.findByRole("link", { name: "Go to Home" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/walkthroughs/walk"));
});

it("offers no Try again for a file that can never import, and plain words for a lost connection", async () => {
  mocks.plot.mockRejectedValueOnce(new BadJobFile("This file was sent to Survey. Open the link there."));
  const view = show("00000000-0000-4000-8000-000000000006");
  expect(await screen.findByText("This file was sent to Survey. Open the link there.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  view.unmount();
  mocks.plot.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  show("00000000-0000-4000-8000-000000000007");
  expect(await screen.findByText("We can’t reach the server. Check your connection and try again.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});
