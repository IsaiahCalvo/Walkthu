// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { watchRightCardFrame, type RightCardFrame } from "./right-card-frame";

function box(html: string, rect: DOMRect) {
  document.body.insertAdjacentHTML("beforeend", html);
  const node = document.body.lastElementChild as HTMLElement;
  node.getBoundingClientRect = () => rect;
  node.getClientRects = () => [rect] as unknown as DOMRectList;
  return node;
}

afterEach(() => {
  document.body.innerHTML = "";
});

it("stands beside an open side panel, glides over with it, and never follows a tab behind", () => {
  vi.stubGlobal("innerWidth", 1000);
  vi.stubGlobal("innerHeight", 800);
  box('<div data-testid="viewer-viewport"></div>', new DOMRect(48, 68, 904, 732));
  box('<div data-tab-behind><i data-viewer-occluder="side"></i></div>', new DOMRect(500, 68, 452, 732));
  const frames: RightCardFrame[] = [];
  const stop = watchRightCardFrame((frame) => frames.push(frame));
  expect(frames).toEqual([{ top: 78, right: 58, bottom: 10 }]);
  window.dispatchEvent(new Event("resize"));
  expect(frames).toHaveLength(1);
  box('<div data-viewer-occluder="side"></div>', new DOMRect(632, 68, 320, 732));
  window.dispatchEvent(new Event("resize"));
  expect(frames[1]).toEqual({ top: 78, right: 378, bottom: 10 });
  stop();
  document.body.lastElementChild?.remove();
  window.dispatchEvent(new Event("resize"));
  expect(frames).toHaveLength(2);
});
