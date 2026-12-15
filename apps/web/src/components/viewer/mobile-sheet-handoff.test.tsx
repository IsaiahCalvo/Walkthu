// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { type FloorRecord } from "@/lib/walkthroughs";
import { deriveSheetEntries } from "./floor-rail-model";
import { MobileSheetHandoff } from "./mobile-sheet-handoff";

const walkthroughId = "32000001-0000-4000-8000-000000000001";
const path = "/walkthroughs/" + walkthroughId;
const floorId = "31000000-0000-4000-8000-000000000111";
const assetId = "31000000-0000-4000-8000-000000000112";
const floor: FloorRecord = {
  id: floorId, name: "North floor", level_index: 1, active_asset_id: assetId,
  floor_assets: [{ id: assetId, format: "pdf", signedUrl: "/asset", storage_path: "file",
    kind: "floor_plan", original_filename: "file.pdf", width: null, height: null }],
};
const floors = [floor];
const copy = { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 1 };
const counts = { [floorId]: 3 };
const entries = deriveSheetEntries(floors, [], counts, [copy, { floorId, assetId, pageIndex: 0, hidden: true }]);
const jump = vi.fn(async (_floor: string, _page: number, _current: () => boolean) => true);
const options = { walkthroughId, floors, entries, counts, fitting: false, jump };
const query = "?sheet=" + floorId + ":1000001:" + assetId;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

it("waits for the target floor, PDF count and geometry, then opens the visible copy exactly once", async () => {
  window.history.replaceState({ tab: "plan" }, "", path + query + "&preserve=1#section");
  const screen = render(<StrictMode><MobileSheetHandoff {...options} floors={[]} entries={[]} counts={{}} /></StrictMode>);
  screen.rerender(<StrictMode><MobileSheetHandoff {...options} entries={[]} counts={{}} /></StrictMode>);
  screen.rerender(<StrictMode><MobileSheetHandoff {...options} fitting /></StrictMode>);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  expect(jump).not.toHaveBeenCalled();
  expect(window.location.search).toContain("sheet=");
  expect(entries[0].pageIndex).toBe(1000001);
  screen.rerender(<StrictMode><MobileSheetHandoff {...options} /></StrictMode>);
  await waitFor(() => expect(jump).toHaveBeenCalledWith(floorId, 1000001, expect.any(Function)));
  expect(window.history.state).toEqual({ tab: "plan" });
  expect(window.location.search + window.location.hash).toBe("?preserve=1#section");
  screen.rerender(<StrictMode><MobileSheetHandoff {...options} counts={{ ...counts }} /></StrictMode>);
  expect(jump).toHaveBeenCalledTimes(1);
});

it("retries after renderer registration, including when the cached phone floor lacks an asset ID", async () => {
  window.history.replaceState(null, "", path + "?sheet=" + floorId + ":2");
  jump.mockResolvedValueOnce(false);
  render(<MobileSheetHandoff {...options} />);
  await waitFor(() => expect(jump).toHaveBeenCalledTimes(2));
  expect(jump).toHaveBeenLastCalledWith(floorId, 2, expect.any(Function));
  expect(window.location.search).toBe("");
});

it.each([floorId + ":0", floorId + ":7", floorId + ":2:" + walkthroughId])(
  "does not navigate to a hidden, missing or replaced page %s", async value => {
    window.history.replaceState(null, "", path + "?sheet=" + value);
    render(<MobileSheetHandoff {...options} />);
    expect((await screen.findByRole("status")).textContent).toContain("Choose a page");
    expect(jump).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

it.each([path, "/walkthroughs/other" + query, path + "?share=1", path + query + "&share=1",
  path + "?sheet=missing:1", path + "?sheet=" + floorId + ":-1", path + query + "&sheet=" + floorId + ":2"])(
  "ignores the wrong path, missing or invalid keys, and Share at %s", async url => {
    window.history.replaceState(null, "", url);
    render(<MobileSheetHandoff {...options} />);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(window.location.pathname + window.location.search).toBe(url);
    expect(jump).not.toHaveBeenCalled();
  });

it.each(["interaction", "unmount", "other document"])("cancels a slow jump after %s", async reason => {
  const slow = Promise.withResolvers<boolean>();
  jump.mockImplementationOnce(() => slow.promise);
  window.history.replaceState(null, "", path + query);
  const ui = render(<MobileSheetHandoff {...options} />);
  await waitFor(() => expect(jump).toHaveBeenCalledOnce());
  const pending = jump.mock.calls[0][2];
  expect(pending()).toBe(true);
  if (reason === "unmount") ui.unmount();
  if (reason === "interaction") fireEvent.pointerDown(document.body);
  if (reason === "other document") window.history.replaceState({}, "", "/walkthroughs/other" + query);
  expect(pending()).toBe(false);
  await act(async () => slow.resolve(false));
  if (reason === "other document") expect(window.location.search).toBe(query);
  expect(screen.queryByRole("status")).toBeNull();
});
