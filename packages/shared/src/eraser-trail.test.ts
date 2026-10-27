// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createEraserTrail } from "./eraser-trail";

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
it("bounds the trail, fades it without pointer input and leaves no idle frame", () => {
  let now = 0, id = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window.performance, "now").mockImplementation(() => now);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => { frames.set(++id, callback); return id; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(frame => { frames.delete(frame); });
  const surface = document.createElement("div"); document.body.append(surface);
  const trail = createEraserTrail(surface);
  for (let i = 0; i < 1000; i++) trail.append(i, 30);
  expect(frames.size).toBe(1);
  const paint = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(now)); };
  paint(); expect(document.querySelectorAll("[data-eraser-trail] path")).toHaveLength(31);
  now = 300; paint();
  expect(document.querySelector("[data-eraser-trail]")).toBeNull(); expect(frames.size).toBe(0);
  trail.append(5, 5); trail.clear(); expect(frames.size).toBe(0);
});
