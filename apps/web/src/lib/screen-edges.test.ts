// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { screenEdges } from "./keep-on-screen";

afterEach(() => document.documentElement.removeAttribute("style"));

it("keeps a menu 8px off every side of the window", () => {
  expect(screenEdges()).toEqual({ left: 8, top: 8, right: 8, bottom: 8 });
});

it("keeps clear of the camera on a phone held sideways", () => {
  document.documentElement.style.setProperty("--app-safe-left", "59px");
  document.documentElement.style.setProperty("--app-safe-right", "0px");
  document.documentElement.style.setProperty("--app-safe-bottom", "21px");
  expect(screenEdges()).toEqual({ left: 67, top: 8, right: 8, bottom: 29 });
});
