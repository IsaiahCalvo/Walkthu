// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { onNodeChangeRefused } from "./node-change-refusals";
import { Pin } from "./pin";

const drag = vi.hoisted(() => ({ end: null as null | ((id: string, dx: number, dy: number) => Promise<void>) }));
vi.mock("./pin-drag", () => ({
  usePinDrag: (_ref: unknown, _id: string, _on: boolean, handlers: { onDragEnd: typeof drag.end }) => {
    drag.end = handlers.onDragEnd;
  },
}));
vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: false, reason: "Node not found." })),
}));

afterEach(cleanup);

// #1026: a drag the server refused stayed at the new spot and said nothing.
it("puts a Node back and says so when its drag is refused", async () => {
  const page = document.createElement("div");
  page.dataset.pageKey = "floor-1:0";
  Object.defineProperty(page, "offsetWidth", { value: 1000 });
  Object.defineProperty(page, "offsetHeight", { value: 1000 });
  page.getBoundingClientRect = () => ({ width: 1000, height: 1000, left: 0, top: 0 }) as DOMRect;
  document.body.append(page);
  const dispatch = vi.fn();
  const refused = vi.fn();
  const stop = onNodeChangeRefused(refused);
  render(
    <ViewerActiveStateProvider value={{ isActive: true, walkthroughId: "w1" }}>
      <Pin
        pinId="n1"
        title="Camera"
        xPct={0.5}
        yPct={0.5}
        pageIndex={0}
        floorId="floor-1"
        isSelected={false}
        isPopupOpen={false}
        isDragging={false}
        dragEnabled
        activeTool="select"
        dispatch={dispatch}
        onPinMount={vi.fn()}
      />
    </ViewerActiveStateProvider>,
    { container: page },
  );
  await act(async () => {
    await drag.end!("n1", 100, 0);
  });
  stop();
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "NODE_POSITION_OPTIMISTIC", xPct: 0.6 }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_POSITION_OPTIMISTIC", pinId: "n1", xPct: 0.5, yPct: 0.5 });
  expect(refused).toHaveBeenCalledWith(expect.objectContaining({ walkthroughId: "w1", reason: "Node not found." }));
});
