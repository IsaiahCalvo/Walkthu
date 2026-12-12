// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { backLayerCount, pushBackLayer, resetBackLayersForTests } from "./back-layer";

// The listener here takes these backs before anyone else hears them, so the
// test waits for the history to settle instead of listening.
async function back(): Promise<void> {
  window.history.back();
  await new Promise((resolve) => setTimeout(resolve, 60));
}

const marked = () => Boolean((window.history.state as Record<string, unknown> | null)?.walkthruBackLayer);

afterEach(() => resetBackLayersForTests());

describe("the back gesture closes the top layer first (Survey's useBackLayer)", () => {
  it("closes the top layer, then the next, and only then lets back leave", async () => {
    const order: string[] = [];
    const removeMenu = pushBackLayer(() => order.push("sheet"));
    pushBackLayer(() => order.push("menu"));
    expect(marked()).toBe(true);
    expect(backLayerCount()).toBe(2);

    await back();
    expect(order).toEqual(["menu"]);
    expect(marked()).toBe(true);

    await back();
    expect(order).toEqual(["menu", "sheet"]);
    expect(backLayerCount()).toBe(0);
    removeMenu();
  });

  it("hides its own backs from the rest of the page", async () => {
    const other = vi.fn();
    window.addEventListener("popstate", other);
    pushBackLayer(() => {});
    await back();
    expect(other).not.toHaveBeenCalled();
    window.removeEventListener("popstate", other);
  });

  it("takes its entry off quietly when the last layer closes another way", async () => {
    const other = vi.fn();
    window.addEventListener("popstate", other);
    const remove = pushBackLayer(() => {});
    expect(marked()).toBe(true);
    remove();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(marked()).toBe(false);
    expect(other).not.toHaveBeenCalled();
    window.removeEventListener("popstate", other);
  });
});
