import { expect, it } from "vitest";
import { createHostStack, firstAnnouncement, firstEntrance } from "./hostStack";

it("shows toasts and dialogs on the newest host and hands back when it goes", () => {
  const stack = createHostStack();
  const root = stack.mount("toast");
  expect(stack.top("toast")).toBe(root.id);
  // A native Modal (the camera) mounts its own host over the root one.
  const camera = stack.mount("toast");
  expect(stack.top("toast")).toBe(camera.id);
  // Dialog hosts are counted on their own.
  expect(stack.top("dialog")).toBeNull();
  camera.unmount();
  expect(stack.top("toast")).toBe(root.id);
  camera.unmount();
  expect(stack.top("toast")).toBe(root.id);
});

it("lets a host that is not on top go without moving the top one", () => {
  const stack = createHostStack();
  const root = stack.mount("dialog");
  const sheet = stack.mount("dialog");
  const camera = stack.mount("dialog");
  sheet.unmount();
  expect(stack.top("dialog")).toBe(camera.id);
  camera.unmount();
  expect(stack.top("dialog")).toBe(root.id);
});

it("tells listeners when the top host changes", () => {
  const stack = createHostStack();
  let calls = 0;
  const off = stack.subscribe(() => calls++);
  const host = stack.mount("toast");
  host.unmount();
  off();
  stack.mount("toast");
  expect(calls).toBe(2);
});

it("reads a toast out once, however many hosts show it", () => {
  expect(firstAnnouncement(910001)).toBe(true);
  expect(firstAnnouncement(910001)).toBe(false);
  expect(firstAnnouncement(910002)).toBe(true);
});

it("plays a toast's entrance once, not again in the host that takes over (KAL-945)", () => {
  expect(firstEntrance(9001)).toBe(true);
  // A sheet's host takes over, then hands back: the toast stays put.
  expect(firstEntrance(9001)).toBe(false);
  expect(firstEntrance(9002)).toBe(true);
});
