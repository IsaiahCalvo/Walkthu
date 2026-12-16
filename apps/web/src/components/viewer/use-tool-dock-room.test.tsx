// @vitest-environment jsdom
// Walkthru #1098: on a phone a walk opened with the plan's lower part under
// the pinned tools bar at the foot. The bar now takes its own band, as the
// top options row does (#947): the viewport stops above it.
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VIEWER_SCOPE_ATTR } from "./viewer-scope";
import { TOOL_DOCK_ROOM_VAR, useToolDockRoom } from "./use-tool-dock-room";

const play = vi.fn();
const beginPanelGlide = vi.fn(() => ({ play }));
vi.mock("@/lib/panel-glide", () => ({ beginPanelGlide: (...args: unknown[]) => beginPanelGlide(...(args as [])) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.body.innerHTML = "";
});

function viewer(height = 49) {
  const scope = document.createElement("div");
  scope.setAttribute(VIEWER_SCOPE_ATTR, "");
  const shell = document.createElement("div");
  Object.defineProperty(shell, "offsetHeight", { value: height });
  scope.appendChild(shell);
  document.body.appendChild(scope);
  return { scope, shell };
}

describe("the pinned bar at the foot takes its own band (#1098)", () => {
  it("opens with the bar's height as room, with no glide", () => {
    const { scope, shell } = viewer();
    renderHook(() => useToolDockRoom(shell, true));
    expect(scope.style.getPropertyValue(TOOL_DOCK_ROOM_VAR)).toBe("49px");
    expect(beginPanelGlide).not.toHaveBeenCalled();
  });

  it("takes no room when the bar sits on a side, and glides when it moves to the foot", () => {
    const { scope, shell } = viewer();
    const { rerender } = renderHook(({ bottom }) => useToolDockRoom(shell, bottom), {
      initialProps: { bottom: false },
    });
    expect(scope.style.getPropertyValue(TOOL_DOCK_ROOM_VAR)).toBe("0px");
    rerender({ bottom: true });
    expect(scope.style.getPropertyValue(TOOL_DOCK_ROOM_VAR)).toBe("49px");
    expect(beginPanelGlide).toHaveBeenCalledWith(scope);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("gives the room back when the bar is hidden", () => {
    const { scope, shell } = viewer();
    const { rerender } = renderHook(({ el }) => useToolDockRoom(el, true), {
      initialProps: { el: shell as HTMLElement | null },
    });
    expect(scope.style.getPropertyValue(TOOL_DOCK_ROOM_VAR)).toBe("49px");
    rerender({ el: null });
    expect(scope.style.getPropertyValue(TOOL_DOCK_ROOM_VAR)).toBe("");
  });
});
