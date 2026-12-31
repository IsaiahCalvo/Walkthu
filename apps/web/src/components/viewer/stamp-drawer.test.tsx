// @vitest-environment jsdom
// KAL-1064: the phone's Stamp drawer: Drawing, Site (with your own words) and Saved.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PLACE_STAMP_EVENT, setCustomStamps } from "./stroke-layer/stamp-tool";
import { StampDrawer } from "./stamp-drawer";

const saveStamps = vi.hoisted(() => vi.fn());
const place = vi.hoisted(() => vi.fn(() => true));
vi.mock("@/app/actions/account-actions", () => ({ saveCustomStampsAction: saveStamps }));
vi.mock("@/lib/account-settings-sync", () => ({ refreshSavedSettings: vi.fn() }));
vi.mock("@/vendor/survey-viewer/src/markLibrary/MarkLibraryPanel.jsx", () => ({ default: () => <p>Saved marks</p> }));
vi.mock("@/vendor/survey-viewer/src/markLibrary/markLibraryPlacement.js", () => ({ placeLibraryItem: place }));

beforeEach(() => {
  localStorage.clear();
  setCustomStamps([]);
  saveStamps.mockReset().mockResolvedValue({ ok: true, preferences: {} });
  place.mockClear();
});
afterEach(cleanup);

const open = async () => {
  render(<StampDrawer open walkthroughId="walk-a" onClose={() => {}} />);
  return screen.findByRole("dialog", { name: "Stamp" });
};

it("drops a drawing stamp in the middle of the page", async () => {
  const dropped = vi.fn();
  window.addEventListener(PLACE_STAMP_EVENT, dropped);
  const sheet = await open();
  expect(within(sheet).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Drawing", "Site", "Saved"]);
  fireEvent.click(within(sheet).getByRole("button", { name: "APPROVED" }));
  expect((dropped.mock.calls[0]![0] as CustomEvent).detail).toEqual({ walkthroughId: "walk-a", text: "APPROVED" });
  window.removeEventListener(PLACE_STAMP_EVENT, dropped);
});

it("signs with the date alone when nobody is signed in", async () => {
  const sheet = await open();
  fireEvent.click(within(sheet).getByRole("switch", { name: "The date" }));
  const tile = within(sheet).getByRole("button", { name: "APPROVED" });
  expect(tile.textContent).toMatch(/^APPROVED[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  fireEvent.click(tile);
  expect(place).toHaveBeenCalledTimes(1);
});

it("adds your own words after the site ones, and takes them away", async () => {
  const sheet = await open();
  fireEvent.click(within(sheet).getByRole("tab", { name: "Site" }));
  fireEvent.change(within(sheet).getByRole("textbox", { name: "New stamp words" }), { target: { value: " Card reader " } });
  fireEvent.click(within(sheet).getByRole("button", { name: "Add" }));
  expect(saveStamps).toHaveBeenCalledWith(["Card reader"]);
  expect(within(sheet).getByRole("button", { name: "Card reader" })).toBeTruthy();
  fireEvent.click(within(sheet).getByRole("button", { name: "Remove stamp Card reader" }));
  expect(within(sheet).queryByRole("button", { name: "Card reader" })).toBeNull();
});

it("keeps saved marks in a tab of their own", async () => {
  const sheet = await open();
  fireEvent.click(within(sheet).getByRole("tab", { name: "Saved" }));
  expect(within(sheet).getByText("Saved marks")).toBeTruthy();
});
