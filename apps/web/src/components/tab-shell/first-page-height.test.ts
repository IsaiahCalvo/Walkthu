// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { firstPageGap, firstPagePlace, openLeftPanelWidth, rememberFirstPage, rememberFirstPagePlace } from "./first-page-height";

beforeEach(() => window.localStorage.clear());

it("knows the room round a page it has laid out, at any window size", () => {
  // An 11 by 17 sheet, 792pt tall, in 796px: the engine scales its 824pt to fit.
  const scale = 796 / 824;
  rememberFirstPage("walk", 792 * scale, 796);
  expect(firstPageGap("walk", 1224 / 792)).toBeCloseTo(16 / 824, 4);
});

it("goes by the shape for a walk this device has not opened", () => {
  expect(firstPageGap("other", 11 / 8.5)).toBe(0.025);
  expect(firstPageGap(undefined, 36 / 24)).toBe(0.009);
});

it("reads storage it can't use as nothing known", () => {
  window.localStorage.setItem("walkthrough.firstPageHeight.v1", "{");
  expect(firstPageGap("walk", 36 / 24)).toBe(0.009);
});

it("keeps the page's place for the same window with the same left panel only", () => {
  const frame = { width: 1440, height: 832 };
  const box = { left: 388, top: 118, width: 984, height: 636 };
  const panel = (open: boolean) =>
    window.localStorage.setItem("walkthrough.railLayout.v1:walk", JSON.stringify({ open, tab: "pages" }));
  panel(true);
  expect(openLeftPanelWidth("walk")).toBe(320);
  rememberFirstPagePlace("walk", frame, box);
  expect(firstPagePlace("walk", frame)).toEqual(box);
  expect(firstPagePlace("walk", { ...frame, width: 1200 })).toBeNull();
  expect(firstPagePlace("other", frame)).toBeNull();
  panel(false);
  expect(openLeftPanelWidth("walk")).toBe(0);
  expect(firstPagePlace("walk", frame)).toBeNull();
});
