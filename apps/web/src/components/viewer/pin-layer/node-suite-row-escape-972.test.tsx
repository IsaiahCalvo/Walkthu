// @vitest-environment jsdom
// Walkthru #972 (suite flag): Escape in the Node card's Location field saved
// the typed text. Its blur ran save() before the put-back value landed. Now
// Escape drops the edit and the old Location stays. On a phone the field
// takes a 44px touch area.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("./node-change-outbox", () => ({ saveNodeChange: save, getPendingNodeChange: () => undefined }));
vi.mock("../viewer-mode", () => ({ useIsReadonly: () => false }));

import { NodeSuiteRow } from "./node-suite-row";

const NODE = { id: "node-972", location: "Room 101", building: null, wing: null, floorLabel: null };

afterEach(() => {
  cleanup();
  save.mockReset();
});

function input() {
  return screen.getByTestId("node-location-input") as HTMLInputElement;
}

it("drops the typed text on Escape and saves nothing", async () => {
  render(<NodeSuiteRow walkthroughId="w-972" node={NODE} />);
  input().focus();
  fireEvent.change(input(), { target: { value: "Wrong" } });
  await act(async () => {
    // The Escape branch blurs the focused field itself.
    fireEvent.keyDown(input(), { key: "Escape" });
  });
  expect(save).not.toHaveBeenCalled();
  expect(input().value).toBe("Room 101");
  expect(document.activeElement).not.toBe(input());
});

it("still saves on the next Enter after an Escape", async () => {
  save.mockResolvedValue({ ok: true });
  render(<NodeSuiteRow walkthroughId="w-972b" node={NODE} />);
  input().focus();
  fireEvent.change(input(), { target: { value: "Wrong" } });
  await act(async () => {
    fireEvent.keyDown(input(), { key: "Escape" });
  });
  input().focus();
  fireEvent.change(input(), { target: { value: "Room 202" } });
  await act(async () => {
    fireEvent.keyDown(input(), { key: "Enter" });
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith("w-972b", "node-972", { location: "Room 202" });
});

it("gives the field a 44px touch area on a touch screen", () => {
  render(<NodeSuiteRow walkthroughId="w-972c" node={NODE} />);
  expect(input().className).toContain("pointer-coarse:min-h-11");
});
