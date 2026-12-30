// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { LIVE_THUMBNAIL_CHANGED_EVENT, onLiveThumbnailChanged } from "./live-thumbnail-cache";

afterEach(() => vi.unstubAllGlobals());

const news = (walkthroughId: string) =>
  window.dispatchEvent(new CustomEvent(LIVE_THUMBNAIL_CHANGED_EVENT, { detail: { walkthroughId } }));

// Every row of Home's list listens. A line to the other tabs for each of 1,000 rows made search slow.
it("reaches every listener by one line to the other tabs, shut with the last one", () => {
  const lines: { onmessage: ((event: { data: unknown }) => void) | null; close: () => void }[] = [];
  const close = vi.fn();
  vi.stubGlobal("BroadcastChannel", class {
    onmessage = null;
    close = close;
    constructor() {
      lines.push(this);
    }
  });
  const heard = [vi.fn(), vi.fn(), vi.fn()];
  const stops = heard.map((tell) => onLiveThumbnailChanged(tell));
  expect(lines).toHaveLength(1);
  news("walk-1");
  lines[0].onmessage?.({ data: { walkthroughId: "walk-2" } });
  for (const tell of heard) expect(tell.mock.calls).toEqual([["walk-1"], ["walk-2"]]);

  stops[0]();
  news("walk-3");
  expect(heard[0]).toHaveBeenCalledTimes(2);
  expect(heard[1]).toHaveBeenCalledTimes(3);
  expect(close).not.toHaveBeenCalled();
  stops[1]();
  stops[2]();
  expect(close).toHaveBeenCalledTimes(1);
  onLiveThumbnailChanged(vi.fn())();
  expect(lines).toHaveLength(2);
});
