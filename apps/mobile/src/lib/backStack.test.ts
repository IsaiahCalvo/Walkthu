import { afterEach, describe, expect, it, vi } from "vitest";
import { backLayerCount, handleBack, hasScreenBack, pushBackLayer, resetBackStack, setScreenBack } from "./backStack";

afterEach(resetBackStack);

describe("Android Back closes the newest thing first (SH-01, MV-B2)", () => {
  it("closes the top layer, then the one under it, then asks the screen", () => {
    const calls: string[] = [];
    setScreenBack(() => {
      calls.push("screen");
      return true;
    });
    const removeSheet = pushBackLayer(() => calls.push("sheet"));
    const removeDialog = pushBackLayer(() => calls.push("dialog"));
    expect(backLayerCount()).toBe(2);
    expect(handleBack()).toBe(true);
    removeDialog();
    expect(handleBack()).toBe(true);
    removeSheet();
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(["dialog", "sheet", "screen"]);
  });

  it("leaves Back to the system when nothing is open and the screen declines", () => {
    expect(handleBack()).toBe(false);
    const remove = setScreenBack(() => false);
    expect(hasScreenBack()).toBe(true);
    expect(handleBack()).toBe(false);
    remove();
    expect(hasScreenBack()).toBe(false);
  });

  it("removes a layer that closes out of order, and a removal runs once", () => {
    const first = vi.fn();
    const second = vi.fn();
    const removeFirst = pushBackLayer(first);
    pushBackLayer(second);
    removeFirst();
    removeFirst();
    handleBack();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it("a newer screen replaces the older, and the older's removal leaves the newer", () => {
    const removeOld = setScreenBack(() => false);
    setScreenBack(() => true);
    removeOld();
    expect(handleBack()).toBe(true);
  });
});
