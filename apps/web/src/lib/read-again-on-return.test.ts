// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { READ_AGAIN_MS, readAgainOnReturn } from "./read-again-on-return";

describe("readAgainOnReturn", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads again on a return after a minute, not before, and not offline", () => {
    let time = 0;
    const read = vi.fn();
    const stop = readAgainOnReturn(read, () => time);
    window.dispatchEvent(new Event("focus"));
    expect(read).not.toHaveBeenCalled();

    time = READ_AGAIN_MS;
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    window.dispatchEvent(new Event("focus"));
    expect(read).not.toHaveBeenCalled();

    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(read).toHaveBeenCalledTimes(1);

    stop();
    time = READ_AGAIN_MS * 3;
    window.dispatchEvent(new Event("focus"));
    expect(read).toHaveBeenCalledTimes(1);
  });
});
