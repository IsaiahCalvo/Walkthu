// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { backLayerCount, hearBack, pushBackLayer, resetBackLayersForTests } from "./back-layer";
import { watchLightPopover } from "./dismiss-rules";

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
    // A layer leaves the list in its own cleanup once it has closed.
    const removeSheet: () => void = pushBackLayer(() => {
      order.push("sheet");
      removeSheet();
    });
    const removeMenu: () => void = pushBackLayer(() => {
      order.push("menu");
      removeMenu();
    });
    expect(marked()).toBe(true);
    expect(backLayerCount()).toBe(2);

    await back();
    expect(order).toEqual(["menu"]);
    expect(marked()).toBe(true);

    await back();
    expect(order).toEqual(["menu", "sheet"]);
    expect(backLayerCount()).toBe(0);
  });

  it("ends the typing first, so a field that saves when you leave it keeps its words", async () => {
    const field = document.body.appendChild(document.createElement("input"));
    const saved = vi.fn();
    field.addEventListener("blur", () => saved(field.value));
    const remove: () => void = pushBackLayer(() => {
      expect(saved).toHaveBeenCalledWith("Lobby");
      field.remove();
      remove();
    });
    field.focus();
    field.value = "Lobby";
    await back();
    expect(saved).toHaveBeenCalledTimes(1);
    expect(backLayerCount()).toBe(0);
  });

  it("keeps a layer whose close refuses (busy), so the next back asks it again", async () => {
    let busy = true;
    const asked = vi.fn();
    const left = vi.fn();
    const remove: () => void = pushBackLayer(() => {
      asked();
      if (!busy) remove();
    });
    await back();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(backLayerCount()).toBe(1);
    // The entry is put back: the next back is ours again, not the page's.
    expect(marked()).toBe(true);
    window.addEventListener("popstate", left);
    busy = false;
    await back();
    expect(asked).toHaveBeenCalledTimes(2);
    expect(backLayerCount()).toBe(0);
    expect(left).not.toHaveBeenCalled();
    window.removeEventListener("popstate", left);
  });

  it("drops a layer only when its own cleanup runs (a React close lands a render later)", async () => {
    let remove: () => void = () => {};
    const closed = vi.fn(() => {
      // React re-renders later, and the effect cleanup removes the layer.
      setTimeout(() => remove(), 0);
    });
    remove = pushBackLayer(closed);
    await back();
    expect(closed).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(backLayerCount()).toBe(0);
    expect(marked()).toBe(false);
  });

  it("does not throw when the browser refuses pushState (Safari's rate limit)", () => {
    const spy = vi.spyOn(window.history, "pushState").mockImplementation(() => {
      throw new Error("SecurityError: too many calls");
    });
    expect(() => pushBackLayer(() => {})).not.toThrow();
    spy.mockRestore();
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

  it("never takes an entry left by a reload for its own: it clears it and pushes a fresh one", async () => {
    window.history.replaceState({ walkthruBackLayer: "from-before-reload" }, "");
    const remove = pushBackLayer(() => {});
    const live = (window.history.state as Record<string, unknown>).walkthruBackLayer;
    expect(live).toBeTruthy();
    expect(live).not.toBe("from-before-reload");
    remove();
    await new Promise((resolve) => setTimeout(resolve, 200));
    // Back on the page's own entry, its old mark gone.
    expect(marked()).toBe(false);
  });

  it("lets a back onto a left-over entry through to the page, and clears its mark", async () => {
    const remove = pushBackLayer(() => {});
    remove();
    await new Promise((resolve) => setTimeout(resolve, 200));
    window.history.replaceState({ walkthruBackLayer: "left-over" }, "");
    window.history.pushState({ page: "next" }, "");
    const other = vi.fn();
    window.addEventListener("popstate", other);
    await back();
    expect(other).toHaveBeenCalled();
    expect(marked()).toBe(false);
    window.removeEventListener("popstate", other);
  });

  it("does not go back when a navigation moved the page on while a layer was open", async () => {
    const remove = pushBackLayer(() => {});
    window.history.pushState({ page: "elsewhere" }, "");
    remove();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((window.history.state as Record<string, unknown>).page).toBe("elsewhere");
  });

  it("leaves no extra entry when a back closes a layer whose close goes to another page (KAL-945)", async () => {
    window.history.pushState({ page: "origin" }, "");
    window.history.pushState({ page: "before" }, "");
    let remove: () => void = () => {};
    remove = pushBackLayer(() => {
      // The router goes elsewhere a moment later, and the layer unmounts.
      setTimeout(() => {
        window.history.pushState({ page: "next" }, "", "?next");
        remove();
      }, 10);
    });
    await back();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((window.history.state as Record<string, unknown>).page).toBe("next");
    expect(marked()).toBe(false);
    // The new page sits right on the page before it: one back reaches it,
    // and the next goes on past it (no copy of it left between).
    await back();
    expect((window.history.state as Record<string, unknown>).page).toBe("before");
    await back();
    expect((window.history.state as Record<string, unknown>).page).toBe("origin");
    window.history.replaceState(null, "", window.location.pathname);
  });

  it("keeps a fresh entry over a page reached while a layer stays open", async () => {
    window.history.pushState({ page: "before" }, "");
    const start = window.history.length;
    const closed = vi.fn();
    pushBackLayer(closed);
    window.history.pushState({ page: "next" }, "");
    // The new page took our entry's place, and the open layer has its own on top.
    expect(window.history.length).toBe(start + 2);
    expect(marked()).toBe(true);
    expect((window.history.state as Record<string, unknown>).page).toBe("next");
    await back();
    expect(closed).toHaveBeenCalledTimes(1);
    expect((window.history.state as Record<string, unknown>).page).toBe("next");
  });
});

describe("Back on a computer with a menu open (Survey, KAL-1052)", () => {
  it("closes the newest menu, stays on the page, and only the next one leaves", async () => {
    hearBack();
    window.history.pushState({}, "", "/walkthroughs/w1");
    const left = vi.fn();
    window.addEventListener("popstate", left);
    const closed: string[] = [];
    const open = (name: string) => {
      const stop: () => void = watchLightPopover({
        contains: () => false,
        close: () => {
          closed.push(name);
          stop();
        },
      });
    };
    open("Share");
    open("Colour");

    await back();
    expect(closed).toEqual(["Colour"]);
    expect(window.location.pathname).toBe("/walkthroughs/w1");
    await back();
    expect(closed).toEqual(["Colour", "Share"]);
    expect(window.location.pathname).toBe("/walkthroughs/w1");
    expect(left).not.toHaveBeenCalled();

    await back();
    expect(window.location.pathname).toBe("/");
    expect(left).toHaveBeenCalledTimes(1);
    window.removeEventListener("popstate", left);
  });
});
