// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cache: vi.fn(async () => {}), thumbs: vi.fn(async () => {}) }));
vi.mock("@/lib/device-cache/device-cache-db", () => ({ clearDeviceCache: mocks.cache }));
vi.mock("@/vendor/survey-viewer/src/services/pageThumbStore.js", () => ({
  pageThumbStore: () => ({ clear: mocks.thumbs }),
}));

import { DeviceCacheReset } from "./device-cache-reset";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

it("keeps nothing of the last account's lists on the sign-in page, and the device's own choices", () => {
  window.localStorage.setItem("walkthru.home.data.v1:u1", "{}");
  window.localStorage.setItem("walkthru.home.projects.v1:u1:/api/suite/projects", "[]");
  window.localStorage.setItem("walkthru.home.listView", "{}");
  window.localStorage.setItem("kalvoe.appearance", "dark");
  render(<DeviceCacheReset />);
  expect(Object.keys(window.localStorage).sort()).toEqual(["kalvoe.appearance", "walkthru.home.listView"]);
  expect(mocks.cache).toHaveBeenCalledOnce();
  expect(mocks.thumbs).toHaveBeenCalledOnce();
});
