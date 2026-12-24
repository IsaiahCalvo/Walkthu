import { describe, expect, it } from "vitest";
import {
  canGrabPick,
  canPickMark,
  doubleClickEditsText,
  markGroup,
  picksOwnGroup,
  picksWhenDrawn,
  toolAfterPlacing,
  toolPress,
  toolSwitchDropsPick,
} from "./tool-press-rules";

type Mark = Parameters<typeof markGroup>[0];
const mark = (stroke: Record<string, unknown>) => ({ stroke }) as unknown as Mark;
const rect = mark({ shape: { kind: "rect" } });
const pen = mark({});
const text = mark({ text: { kind: "text", value: "Hi", fontSizePx: 16 } });
const stamp = mark({ text: { kind: "stamp", value: "OK", fontSizePx: 16 } });

describe("which marks a tool picks (Survey's table)", () => {
  it("names the group that makes a mark", () => {
    expect([rect, pen, text, stamp].map(markGroup)).toEqual(["shape", "draw", "review", "review"]);
  });

  it("lets a shape tool pick shapes, not ink or text", () => {
    expect(picksOwnGroup("shape-rect")).toBe(true);
    expect(canPickMark("shape-line", rect)).toBe(true);
    expect(canPickMark("shape-rect", pen)).toBe(false);
    expect(canPickMark("shape-rect", text)).toBe(false);
    expect(canPickMark("text", text)).toBe(true);
  });

  it("picks a hyperlink with its own tool only", () => {
    const link = mark({ shape: { kind: "rect" }, link: { kind: "url", href: "https://example.com" } });
    expect(markGroup(link)).toBe("link");
    expect(canPickMark("hyperlink", link)).toBe(true);
    expect(canPickMark("hyperlink", rect)).toBe(false);
    expect(canPickMark("shape-rect", link)).toBe(false);
  });

  it("puts a tool that can't hold what was just placed down to Select", () => {
    const picture = mark({ image: { src: "data:image/png;base64,AA==", width: 4, height: 4 } });
    expect(toolAfterPlacing("pan", [picture])).toBe("pan");
    expect(toolAfterPlacing("select", [picture])).toBe("select");
    expect(toolAfterPlacing("pen", [pen])).toBe("select");
    expect(toolAfterPlacing("hyperlink", [picture])).toBe("select");
    expect(toolAfterPlacing("shape-rect", [rect])).toBe("shape-rect");
    expect(toolAfterPlacing("shape-rect", [rect, text])).toBe("select");
  });

  it("lets a pen pick nothing", () => {
    expect(picksOwnGroup("pen")).toBe(false);
    expect(canGrabPick("pen", [rect])).toBe(false);
  });

  it("moves a pick only when every mark in it is the tool's own", () => {
    expect(canGrabPick("shape-rect", [rect])).toBe(true);
    expect(canGrabPick("shape-rect", [rect, pen])).toBe(false);
  });

  it("picks with a click on a mark, and drops the pick on bare page", () => {
    expect(toolPress("shape-rect", rect, { hasSelection: false, shiftKey: false }).click).toBe("select");
    expect(toolPress("shape-rect", null, { hasSelection: true, shiftKey: false }).click).toBe("deselect");
    // The text tool picks a text box, it does not open it or start another.
    expect(toolPress("text", text, { hasSelection: false, shiftKey: false })).toMatchObject({ click: "select", drag: "none" });
  });

  it("picks a shape once drawn, not ink", () => {
    expect(picksWhenDrawn("shape-rect")).toBe(true);
    expect(picksWhenDrawn("pen")).toBe(false);
  });

  it("keeps the pick between Pan and Select and drops it for a drawing tool", () => {
    expect(toolSwitchDropsPick("select", "pan")).toBe(false);
    expect(toolSwitchDropsPick("pan", "select")).toBe(false);
    expect(toolSwitchDropsPick("select", "pen")).toBe(true);
  });

  it("types on a mouse double-click only in a box that was picked before it", () => {
    expect(doubleClickEditsText("select", true, "mouse")).toBe(true);
    expect(doubleClickEditsText("select", false, "mouse")).toBe(false);
  });
});
