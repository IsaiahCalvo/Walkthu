// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HomeToastProvider } from "@/components/upload/home/home-toast";

const kept = vi.hoisted(() => ({ files: [] as { id: string; name: string }[] }));
const move = vi.hoisted(() => vi.fn());
vi.mock("@/lib/device-walkthrough/store", () => ({ listDeviceWalkthroughs: async () => [...kept.files] }));
vi.mock("@/lib/device-walkthrough/move-to-account-client", () => ({ moveToAccount: move }));

import { DeviceFilesStrip } from "./device-files-strip";

beforeEach(() => {
  kept.files = [{ id: "a", name: "Site plan" }, { id: "b", name: "Riser" }];
  move.mockReset();
  move.mockImplementation(async (id: string) => {
    kept.files = kept.files.filter((file) => file.id !== id);
    return { ok: true, walkthroughId: `w-${id}` };
  });
});
afterEach(cleanup);

const show = (onSaved = vi.fn()) => {
  render(<HomeToastProvider><DeviceFilesStrip onSaved={onSaved} /></HomeToastProvider>);
  return onSaved;
};

test("a file made before signing in is named on Home, and one press saves it", async () => {
  kept.files = [{ id: "a", name: "Site plan" }];
  const onSaved = show();
  expect((await screen.findByTestId("device-files-strip")).textContent).toContain("“Site plan” is only on this device.");
  fireEvent.click(screen.getByRole("button", { name: "Save to my account" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(move).toHaveBeenCalledWith("a");
  expect(screen.queryByTestId("device-files-strip")).toBeNull();
});

test("several files go one after the other, once however often it is pressed", async () => {
  const onSaved = show();
  const button = await screen.findByRole("button", { name: "Save all to my account" });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(move.mock.calls.map(([id]) => id)).toEqual(["a", "b"]);
});

test("a refused file stops the rest, says why, and stays on the strip", async () => {
  move.mockResolvedValue({ ok: false, reason: "Your plan is full." });
  const onSaved = show();
  fireEvent.click(await screen.findByRole("button", { name: "Save all to my account" }));
  await screen.findByText("Your plan is full.");
  await act(async () => {});
  expect(move).toHaveBeenCalledTimes(1);
  expect(onSaved).not.toHaveBeenCalled();
  expect(screen.getByTestId("device-files-strip").textContent).toContain("2 files are only on this device.");
});

test("nothing kept on this device shows nothing", async () => {
  kept.files = [];
  show();
  await act(async () => {});
  expect(screen.queryByTestId("device-files-strip")).toBeNull();
});
