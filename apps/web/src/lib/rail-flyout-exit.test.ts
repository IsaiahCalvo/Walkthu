// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { installRailFlyoutExit } from "./rail-flyout-exit";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const reduced = (matches: boolean) => vi.stubGlobal("matchMedia", (media: string) => ({ media, matches, addEventListener() {}, removeEventListener() {} }));

it("a rail's card fades out where it stood, and takes no press while it goes", async () => {
  reduced(false);
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  installRailFlyoutExit(document);
  document.body.innerHTML = '<div id="host"><div class="rail-flyout toolbars-card">Toolbars</div></div>';
  document.querySelector(".rail-flyout")!.remove();
  await Promise.resolve();
  const copy = document.querySelector<HTMLElement>("#host > .rail-flyout")!;
  expect(copy.getAttribute("data-exit-copy")).toBe("menu");
  expect(copy.getAttribute("data-menu-motion")).toBe("fade");
  expect(copy.hasAttribute("inert")).toBe(true);
  vi.advanceTimersByTime(100);
  await Promise.resolve();
  expect(document.querySelector(".rail-flyout")).toBeNull();
});

it("goes at once under Reduce motion", async () => {
  reduced(true);
  installRailFlyoutExit(document);
  document.body.innerHTML = '<div class="rail-flyout"></div>';
  document.querySelector(".rail-flyout")!.remove();
  await Promise.resolve();
  expect(document.querySelector(".rail-flyout")).toBeNull();
});
