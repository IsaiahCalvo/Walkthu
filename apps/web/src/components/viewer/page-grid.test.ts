// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  PAGE_GRID_STEP_VAR,
  applyPageGrid,
  loadPageGrid,
  setPageGrid,
} from "./page-grid";

afterEach(() => {
  applyPageGrid("off");
  window.localStorage.clear();
});

describe("page grid", () => {
  it("turns the grid on with the cell size in PDF points", () => {
    applyPageGrid("fine");
    const root = document.documentElement;
    expect(root.dataset.pageGrid).toBe("on");
    expect(root.style.getPropertyValue(PAGE_GRID_STEP_VAR)).toBe("18");
    applyPageGrid("wide");
    expect(root.style.getPropertyValue(PAGE_GRID_STEP_VAR)).toBe("72");
    applyPageGrid("off");
    expect(root.dataset.pageGrid).toBeUndefined();
    expect(root.style.getPropertyValue(PAGE_GRID_STEP_VAR)).toBe("");
  });

  it("remembers the size on this device and tells listeners", () => {
    let heard: unknown = null;
    window.addEventListener("walkthrough:page-grid", (event) => {
      heard = (event as CustomEvent).detail;
    });
    expect(loadPageGrid()).toBe("off");
    setPageGrid("normal");
    expect(loadPageGrid()).toBe("normal");
    expect(heard).toBe("normal");
  });

  it("ignores a saved value it does not know", () => {
    window.localStorage.setItem("walkthrough.pageGrid", "huge");
    expect(loadPageGrid()).toBe("off");
  });
});
