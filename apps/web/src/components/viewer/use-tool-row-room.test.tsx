// @vitest-environment jsdom
// Walkthru #947: the Node tool's options row lay over the top of the page,
// and at the top of a document the page's top edge sat under it. The row
// now takes its own band, as Survey's second row does: the plan moves down
// to make room, in one glide.
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VIEWER_SCOPE_ATTR } from "./viewer-scope";
import { TOOL_ROW_ROOM_VAR, useToolRowRoom } from "./use-tool-row-room";

const play = vi.fn();
const beginPanelGlide = vi.fn(() => ({ play }));
vi.mock("@/lib/panel-glide", () => ({ beginPanelGlide: (...args: unknown[]) => beginPanelGlide(...(args as [])) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.body.innerHTML = "";
});

function viewer() {
  const scope = document.createElement("div");
  scope.setAttribute(VIEWER_SCOPE_ATTR, "");
  const slot = document.createElement("div");
  scope.appendChild(slot);
  document.body.appendChild(scope);
  const showRow = (height: number) => {
    const row = document.createElement("div");
    Object.defineProperty(row, "offsetHeight", { value: height });
    slot.replaceChildren(row);
  };
  return { scope, slot, showRow };
}

describe("a tool's options row takes its own band (#947)", () => {
  it("opens with no room and no glide", () => {
    const { scope, slot } = viewer();
    renderHook(() => useToolRowRoom(slot, false));
    expect(scope.style.getPropertyValue(TOOL_ROW_ROOM_VAR)).toBe("0px");
    expect(beginPanelGlide).not.toHaveBeenCalled();
  });

  it("makes room the row's height when it opens, and gives it back when it goes, each in a glide", () => {
    const { scope, slot, showRow } = viewer();
    const { rerender } = renderHook(({ shown }) => useToolRowRoom(slot, shown), { initialProps: { shown: false } });
    showRow(36);
    rerender({ shown: true });
    expect(scope.style.getPropertyValue(TOOL_ROW_ROOM_VAR)).toBe("36px");
    expect(beginPanelGlide).toHaveBeenCalledWith(scope);
    expect(play).toHaveBeenCalledTimes(1);
    rerender({ shown: false });
    expect(scope.style.getPropertyValue(TOOL_ROW_ROOM_VAR)).toBe("0px");
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("clears the room when the viewer goes", () => {
    const { scope, slot, showRow } = viewer();
    showRow(48);
    const { unmount } = renderHook(() => useToolRowRoom(slot, true));
    expect(scope.style.getPropertyValue(TOOL_ROW_ROOM_VAR)).toBe("48px");
    unmount();
    expect(scope.style.getPropertyValue(TOOL_ROW_ROOM_VAR)).toBe("");
  });
});
