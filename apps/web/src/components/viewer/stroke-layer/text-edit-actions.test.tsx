// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextEditActions } from "./text-edit-actions";

const area = vi.hoisted(() => ({ value: { left: 0, top: 0, right: 600, bottom: 400 } }));
vi.mock("@/vendor/survey-viewer/src/utils/pageAnchoredControls.js", async (original) => ({
  ...(await original<object>()),
  visibleAreaInHost: () => area.value,
}));

afterEach(cleanup);

function pairFor(box: { x: number; y: number; w: number; h: number }, leader?: { x: number; y: number }[]) {
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get: () => document.body });
  render(<TextEditActions box={box} leader={leader} scale={1} onCancel={vi.fn()} onKeep={vi.fn()} />);
  return screen.getByRole("button", { name: "Keep text" }).parentElement!;
}

describe("the tick and cross of an open text box", () => {
  it("sit under the box, in its middle", () => {
    const pair = pairFor({ x: 100, y: 100, w: 200, h: 40 });
    expect(pair.dataset.side).toBe("below");
    expect(pair.style.top).toBe("144px");
    expect(pair.style.left).toBe("152px");
  });

  it("go above it when what can be seen ends just under the box", () => {
    const pair = pairFor({ x: 100, y: 340, w: 200, h: 40 });
    expect(pair.dataset.side).toBe("above");
    expect(pair.style.top).toBe("292px");
  });

  it("keep off a callout's leader", () => {
    const pair = pairFor({ x: 100, y: 100, w: 200, h: 40 }, [{ x: 200, y: 300 }, { x: 200, y: 140 }]);
    expect(pair.dataset.side).toBe("above");
  });

  it("keep a finger's tap from becoming a pan of the page", () => {
    // The page's touch handling leaves alone what carries this mark (PdfjsViewerContainer).
    expect(pairFor({ x: 100, y: 100, w: 200, h: 40 }).dataset.panInteractive).toBe("true");
  });
});
