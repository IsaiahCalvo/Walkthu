// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { panelsThatGiveWay, useSidePanelRoom } from "./side-panel-room";

const panel = (width: number, close: (() => void) | null = () => {}) => ({ width, close });

describe("two side panels in a small window", () => {
  it("closes the panel opened first where the plan would be a sliver", () => {
    const [left, right] = [panel(320), panel(320)];
    expect(panelsThatGiveWay(834, [left, right])).toEqual([left]);
    expect(panelsThatGiveWay(834, [right, left])).toEqual([right]);
  });

  it("keeps both where the plan has room, and never closes the only one", () => {
    expect(panelsThatGiveWay(1180, [panel(320), panel(320)])).toEqual([]);
    expect(panelsThatGiveWay(500, [panel(320)])).toEqual([]);
  });

  it("closes only as many as it must", () => {
    const [left, right, node] = [panel(320), panel(320), panel(380)];
    expect(panelsThatGiveWay(1180, [left, right, node])).toEqual([left]);
  });

  it("leaves a pinned panel in place", () => {
    const [pinned, left, right] = [panel(260, null), panel(320), panel(320)];
    expect(panelsThatGiveWay(1180, [pinned, left, right])).toEqual([left]);
  });
});

describe("useSidePanelRoom", () => {
  const width = window.innerWidth;
  afterEach(() => {
    window.innerWidth = width;
  });
  const mountPanel = (id: string, open: boolean, close: () => void) =>
    renderHook((props) => useSidePanelRoom(props.id, props.open, 320, props.close), { initialProps: { id, open, close } });

  it("tells the first panel to close as the second opens, in this walk only", () => {
    window.innerWidth = 834;
    const [closeLeft, closeRight, closeOther] = [vi.fn(), vi.fn(), vi.fn()];
    mountPanel("other", true, closeOther);
    mountPanel("walk", true, closeLeft);
    const right = mountPanel("walk", false, closeRight);
    expect(closeLeft).not.toHaveBeenCalled();
    right.rerender({ id: "walk", open: true, close: closeRight });
    expect(closeLeft).toHaveBeenCalledTimes(1);
    expect(closeRight).not.toHaveBeenCalled();
    expect(closeOther).not.toHaveBeenCalled();
  });

  it("makes room when the window gets narrow", () => {
    window.innerWidth = 1400;
    const [closeLeft, closeRight] = [vi.fn(), vi.fn()];
    mountPanel("narrow", true, closeLeft);
    mountPanel("narrow", true, closeRight);
    expect(closeLeft).not.toHaveBeenCalled();
    window.innerWidth = 900;
    window.dispatchEvent(new Event("resize"));
    expect(closeLeft).toHaveBeenCalled();
    expect(closeRight).not.toHaveBeenCalled();
  });
});
