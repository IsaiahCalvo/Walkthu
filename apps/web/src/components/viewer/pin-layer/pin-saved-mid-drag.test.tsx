// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { Pin } from "./pin";
import { INITIAL_PIN_STATE, pinReducer } from "./pin-state";
import { nodeDrawKey, noteSavedNode } from "./saved-node-ids";

const save = vi.hoisted(() => vi.fn(async () => null));
vi.mock("./save-node-move", () => ({ saveNodeMove: save }));

afterEach(cleanup);

// KAL-1054: on a slow connection a Node dragged right after it was put down
// jumped back when its save landed, and the drag was lost.
it("keeps a drag going when the Node gets its saved id", () => {
  const page = document.createElement("div");
  page.dataset.pageKey = "floor-1:0";
  Object.defineProperty(page, "offsetWidth", { value: 1000 });
  Object.defineProperty(page, "offsetHeight", { value: 1000 });
  page.getBoundingClientRect = () => ({ width: 1000, height: 1000, left: 0, top: 0 }) as DOMRect;
  document.body.append(page);
  const shown = (id: string, xPct: number) => (
    <ViewerActiveStateProvider value={{ isActive: true, walkthroughId: "w1" }}>
      <Pin
        key={nodeDrawKey(id)}
        pinId={id}
        title="Node 1"
        xPct={xPct}
        yPct={0.5}
        pageIndex={0}
        floorId="floor-1"
        isSelected={false}
        isPopupOpen={false}
        isDragging={false}
        dragEnabled
        activeTool="select"
        dispatch={vi.fn()}
        onPinMount={vi.fn()}
      />
    </ViewerActiveStateProvider>
  );
  const view = render(shown("optimistic-1", 0.5), { container: page });
  const circle = page.querySelector<HTMLElement>("[data-pin-id]")!;
  fireEvent.pointerDown(circle, { pointerId: 1, button: 0, isPrimary: true, clientX: 500, clientY: 500 });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 560, clientY: 500 });
  expect(circle.style.left).toContain("60px");

  noteSavedNode("optimistic-1", "saved-1", "Node 1");
  view.rerender(shown("saved-1", 0.5001));
  expect(page.querySelector("[data-pin-id]")).toBe(circle);
  expect(circle.dataset.pinId).toBe("saved-1");
  expect(circle.style.left).toContain("60px");

  fireEvent.pointerMove(window, { pointerId: 1, clientX: 600, clientY: 500 });
  fireEvent.pointerUp(window, { pointerId: 1, clientX: 600, clientY: 500 });
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ pinId: "saved-1", to: { xPct: 0.6001, yPct: 0.5 } }));
});

it("still knows which Node is held once it is saved", () => {
  const held = pinReducer(INITIAL_PIN_STATE, { type: "DRAG_STARTED", pinId: "optimistic-2" });
  const node = { id: "saved-2", floor_id: "f", title: "Node 2", nodeTypeId: null, pageIndex: 0, xPct: 0.1, yPct: 0.1, updated_at: "" };
  const next = pinReducer(held, { type: "OPTIMISTIC_NODE_CONFIRMED", tempId: "optimistic-2", node: node as never });
  expect(next.dragPinId).toBe("saved-2");
});
