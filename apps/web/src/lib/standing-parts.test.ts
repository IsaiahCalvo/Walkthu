// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";
import { standingParts } from "./standing-parts";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

it("walks the page once while nothing changes", () => {
  document.body.innerHTML = '<div class="pinned-dock"></div>';
  const walk = vi.spyOn(document, "querySelectorAll");
  expect(standingParts(".pinned-dock")).toHaveLength(1);
  expect(standingParts(".pinned-dock")).toHaveLength(1);
  expect(walk).toHaveBeenCalledTimes(1);
});

it("sees a part that came, went or changed in the same turn", async () => {
  document.body.innerHTML = "<div></div>";
  const box = document.body.firstElementChild!;
  expect(standingParts('[data-viewer-occluder="side"]')).toHaveLength(0);
  box.setAttribute("data-viewer-occluder", "side");
  expect(standingParts('[data-viewer-occluder="side"]')).toEqual([box]);
  box.remove();
  expect(standingParts('[data-viewer-occluder="side"]')).toHaveLength(0);
  document.body.append(box);
  await Promise.resolve();
  expect(standingParts('[data-viewer-occluder="side"]')).toEqual([box]);
});
