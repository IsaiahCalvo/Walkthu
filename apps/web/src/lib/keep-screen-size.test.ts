// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";
import { keepScreenSize } from "./keep-screen-size";

afterEach(() => {
  document.body.innerHTML = "";
});

function plan() {
  document.body.innerHTML =
    '<div data-testid="viewer-viewport"><div id="plan"><div data-page-frame="a"><i id="one"></i><i id="two"></i></div></div></div>';
  const page = document.querySelector<HTMLElement>("[data-page-frame]")!;
  let width = 600;
  Object.defineProperty(page, "offsetWidth", { value: 600 });
  const read = vi.spyOn(page, "getBoundingClientRect").mockImplementation(() => ({ width }) as DOMRect);
  const zoom = async (to: number) => {
    width = 600 * to;
    document.getElementById("plan")!.style.transform = `scale(${to})`;
    await Promise.resolve();
  };
  const scaleOf = (id: string) => document.getElementById(id)!.style.getPropertyValue("--page-box-scale");
  return { read, zoom, scaleOf };
}

it("gives each thing the page's real scale at every step of a zoom, and reads each page once", async () => {
  const { read, zoom, scaleOf } = plan();
  const stops = ["one", "two"].map((id) => keepScreenSize(document.getElementById(id)));
  await zoom(1.5);
  expect([scaleOf("one"), scaleOf("two")]).toEqual(["1.5", "1.5"]);
  expect(read).toHaveBeenCalledTimes(1);
  await zoom(0.25);
  expect(scaleOf("two")).toBe("0.25");
  for (const stop of stops) stop();
  expect(scaleOf("one")).toBe("");
  await zoom(3);
  expect(scaleOf("one")).toBe("");
});

it("leaves the size alone on a page out of sight", async () => {
  const { zoom, scaleOf } = plan();
  const stop = keepScreenSize(document.getElementById("one"));
  await zoom(2);
  await zoom(0);
  expect(scaleOf("one")).toBe("2");
  stop();
});
