// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DrawingVersionsDialog } from "./drawing-versions-dialog";

const { list, openVersion, upload } = vi.hoisted(() => ({
  list: vi.fn(), openVersion: vi.fn(), upload: vi.fn(),
}));

vi.mock("@/app/actions/drawing-revision-actions", () => ({
  listDrawingVersionsAction: list,
  openDrawingVersionAction: openVersion,
}));
vi.mock("@/lib/drawing-revision-upload", () => ({ uploadDrawingRevision: upload }));

const ref = { walkthroughId: "walk", floorId: "floor" };
const history = {
  ok: true,
  versions: [2, 1].map((version) => ({
    assetId: "drawing-" + version, version, fileName: "Plan " + version + ".pdf",
    current: version === 2, format: "pdf", uploadedAt: "2026-01-01",
  })),
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("retries a failed history lookup and closes only the failed preview tab", async () => {
  list.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(history);
  const tab = { location: { href: "" }, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  openVersion.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true, url: "/old" });
  render(<DrawingVersionsDialog {...ref} pageLabel="Page 3" onClose={vi.fn()} onRevised={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Plan 2.pdf")).toBeTruthy();
  expect(screen.getByText("Plan 1.pdf")).toBeTruthy();
  const open = screen.getByRole("button", { name: "Open" });
  fireEvent.click(open);
  expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t open");
  expect(tab.close).toHaveBeenCalledTimes(1);
  fireEvent.click(open);
  await waitFor(() => expect(tab.location.href).toBe("/old"));
  expect(openVersion).toHaveBeenCalledWith({ ...ref, assetId: "drawing-1" });
  expect(tab.close).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("releases the dialog when upload rejects, then permits selecting the same file again", async () => {
  list.mockResolvedValue(history);
  upload.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true, version: 3 });
  const file = new File(["pdf"], "Plan 3.pdf");
  const onRevised = vi.fn();
  const onClose = vi.fn();
  render(<DrawingVersionsDialog {...ref} pageLabel="Page 3" initialFile={file} onClose={onClose} onRevised={onRevised} />);
  expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t confirm");
  expect(screen.queryByTestId("drawing-revision-progress")).toBeNull();
  expect(onRevised).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(onClose).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByLabelText("Choose the new version"), { target: { files: [file] } });
  await waitFor(() => expect(onRevised).toHaveBeenCalledWith(3));
  expect(upload).toHaveBeenCalledTimes(2);
  expect(upload).toHaveBeenCalledWith(expect.objectContaining({ ...ref, file }));
});

it("has the browser ask before the page closes while a version goes up, and not after", async () => {
  list.mockResolvedValue(history);
  let done: (result: unknown) => void = () => {};
  upload.mockReturnValue(new Promise((resolve) => { done = resolve; }));
  render(<DrawingVersionsDialog {...ref} pageLabel="Page 3" initialFile={new File(["pdf"], "Plan 3.pdf")} onClose={vi.fn()} onRevised={vi.fn()} />);
  await waitFor(() => expect(upload).toHaveBeenCalled());
  const leave = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  await waitFor(() => expect(leave()).toBe(true));
  done({ ok: false, reason: "No room." });
  await screen.findByText("No room.");
  expect(leave()).toBe(false);
});
