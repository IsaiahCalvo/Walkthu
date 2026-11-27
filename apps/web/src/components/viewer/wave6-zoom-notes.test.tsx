// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import { useViewerTransformSession } from "./use-viewer-transform-session";

describe("Walkthru Wave 6 fixes (#373, #378)", () => {
  it("syncs transform scale immediately when applyLiveTransform is called with immediate: true (#373)", () => {
    const { result } = renderHook(() =>
      useViewerTransformSession({
        initialViewerSession: null,
      }),
    );

    expect(result.current.transform.scale).toBe(1);

    act(() => {
      result.current.applyLiveTransform(
        { tx: 10, ty: 20, scale: 1.2 },
        { immediate: true },
      );
    });

    expect(result.current.transform.scale).toBe(1.2);
    expect(result.current.transformRef.current.scale).toBe(1.2);
  });

  it("ignores viewer hotkeys when focus is inside the open global workspace Notes panel (#378)", () => {
    const aside = document.createElement("aside");
    aside.setAttribute("data-testid", "global-workspace-panel");
    aside.setAttribute("data-open", "true");
    const body = document.createElement("div");
    aside.appendChild(body);
    document.body.appendChild(aside);

    expect(shouldIgnoreViewerHotkeyTarget(body)).toBe(true);

    aside.setAttribute("data-open", "false");
    expect(shouldIgnoreViewerHotkeyTarget(body)).toBe(false);

    aside.remove();
  });
});
