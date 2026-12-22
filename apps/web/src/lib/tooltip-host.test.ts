// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TOOLTIP_DELAY_MS,
  TOOLTIP_WARM_MS,
  installTooltipHost,
  pickTooltipSide,
  placeTooltip,
} from "./tooltip-host";

// jsdom has no PointerEvent; a MouseEvent with a pointerType stands in.
const pointer = (type: string, target: Element, pointerType = "mouse", relatedTarget: Element | null = null) => {
  const event = new MouseEvent(type, { bubbles: true, relatedTarget });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  target.dispatchEvent(event);
};

const button = (attrs: Record<string, string>, text = "") => {
  const el = document.createElement("button");
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.textContent = text;
  document.body.appendChild(el);
  return el;
};

const chip = () => document.querySelector<HTMLElement>(".app-tooltip");
const chipOpen = () => chip()?.dataset.open === "true";

describe("tooltip host", () => {
  let stop: (() => void) | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    stop = installTooltipHost(window);
  });

  afterEach(() => {
    stop?.();
    stop = null;
    document.documentElement.removeAttribute("data-focus-ring");
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("waits before the first chip", () => {
    const zoom = button({ "data-tip": "Zoom in" });
    pointer("pointerover", zoom);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS - 1);
    expect(chipOpen()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(chipOpen()).toBe(true);
    expect(chip()?.textContent).toBe("Zoom in");
    expect(chip()?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows no chip over a button whose own menu is open", () => {
    const more = button({ "data-tip": "More", "aria-haspopup": "menu", "aria-expanded": "true" });
    pointer("pointerover", more);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(chipOpen()).toBe(false);
  });

  it("shows no chip over a row's More button while the rows' one menu is open", () => {
    const more = button({ "data-tip": "More", "aria-haspopup": "menu" });
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.appendChild(menu);
    pointer("pointerover", more);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(chipOpen()).toBe(false);
  });

  it("shows the next chip at once while warm, then waits again", () => {
    const a = button({ "data-tip": "Undo" });
    const b = button({ "data-tip": "Redo" });
    pointer("pointerover", a);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    pointer("pointerout", a, "mouse", b);
    expect(chipOpen()).toBe(false);
    pointer("pointerover", b);
    expect(chipOpen()).toBe(true);
    expect(chip()?.textContent).toBe("Redo");

    pointer("pointerout", b, "mouse", document.body);
    vi.advanceTimersByTime(TOOLTIP_WARM_MS + 1);
    pointer("pointerover", a);
    expect(chipOpen()).toBe(false);
  });

  it("never shows a chip that the pointer left before the wait ended", () => {
    const a = button({ "data-tip": "Undo" });
    pointer("pointerover", a);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS - 50);
    pointer("pointerout", a, "mouse", document.body);
    vi.advanceTimersByTime(200);
    expect(chipOpen()).toBe(false);
  });

  it("takes a native title so the browser's own tooltip never shows", () => {
    const icon = button({ title: "Close tab" });
    pointer("pointerover", icon);
    expect(icon.hasAttribute("title")).toBe(false);
    expect(icon.getAttribute("data-tip")).toBe("Close tab");
    expect(icon.getAttribute("aria-label")).toBe("Close tab");
  });

  it("leaves the name alone when the control has its own", () => {
    const labelled = button({ title: "Close this tab", "aria-label": "Close tab" });
    const worded = button({ title: "Saves the walkthrough" }, "Save");
    pointer("pointerover", labelled);
    pointer("pointerover", worded);
    expect(labelled.getAttribute("aria-label")).toBe("Close tab");
    expect(worded.hasAttribute("aria-label")).toBe(false);
  });

  it("uses an icon button's name when it has no hint of its own", () => {
    const icon = button({ "aria-label": "Zoom in" });
    const worded = button({ "aria-label": "Save the walkthrough" }, "Save");
    const toggle = button({ "aria-label": "Dark pages", role: "switch" });
    pointer("pointerover", icon);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(chip()?.textContent).toBe("Zoom in");
    expect(icon.hasAttribute("data-tip")).toBe(false);

    pointer("pointerout", icon, "mouse", worded);
    pointer("pointerover", worded);
    expect(chipOpen()).toBe(false);
    pointer("pointerover", toggle);
    expect(chipOpen()).toBe(false);

    const glyph = button({ "aria-label": "Close tab" }, "×");
    pointer("pointerover", glyph);
    expect(chip()?.textContent).toBe("Close tab");
  });

  it("lets a hint round a control beat the control's name, and \"\" turn it off", () => {
    const wrap = document.createElement("span");
    wrap.setAttribute("data-tip", "Pen · 2px");
    const off = document.createElement("span");
    off.setAttribute("data-tip", "");
    document.body.append(wrap, off);
    const pen = button({ "aria-label": "Use pinned Pen, 2px" });
    const dragged = button({ "aria-label": "Use pinned Marker" });
    wrap.appendChild(pen);
    off.appendChild(dragged);

    pointer("pointerover", pen);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(chip()?.textContent).toBe("Pen · 2px");
    pointer("pointerout", pen, "mouse", dragged);
    pointer("pointerover", dragged);
    expect(chipOpen()).toBe(false);
  });

  it("takes a title that changes while the chip is up", async () => {
    const mute = button({ title: "Mute" });
    pointer("pointerover", mute);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(chip()?.textContent).toBe("Mute");
    mute.setAttribute("title", "Unmute");
    await Promise.resolve();
    expect(mute.hasAttribute("title")).toBe(false);
    expect(chip()?.textContent).toBe("Unmute");
  });

  it("stays quiet for touch and pen", () => {
    const a = button({ "data-tip": "Undo" });
    pointer("pointerover", a, "touch");
    pointer("pointerover", a, "pen");
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS * 2);
    expect(chipOpen()).toBe(false);
  });

  it("hides on press and stays hidden until the pointer leaves", () => {
    const a = button({ "data-tip": "Share" });
    const inner = document.createElement("span");
    a.appendChild(inner);
    pointer("pointerover", a);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    pointer("pointerdown", a);
    expect(chipOpen()).toBe(false);
    pointer("pointerup", a);
    pointer("pointerover", inner);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(chipOpen()).toBe(false);

    pointer("pointerout", a, "mouse", document.body);
    pointer("pointerover", a);
    expect(chipOpen()).toBe(true);
  });

  it("shows at once on keyboard focus, and not on a click's focus", () => {
    const a = button({ "data-tip": "Sheets" });
    document.documentElement.setAttribute("data-focus-ring", "pointer");
    a.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(chipOpen()).toBe(false);

    document.documentElement.setAttribute("data-focus-ring", "keyboard");
    a.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(chipOpen()).toBe(true);
    a.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(chipOpen()).toBe(false);
  });

  it("hides on Escape and on scroll", () => {
    const a = button({ "data-tip": "Sheets" });
    pointer("pointerover", a);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(chipOpen()).toBe(false);

    pointer("pointerout", a, "mouse", document.body);
    pointer("pointerover", a);
    expect(chipOpen()).toBe(true);
    document.dispatchEvent(new Event("scroll"));
    expect(chipOpen()).toBe(false);
  });

  it("removes the chip when stopped", () => {
    const a = button({ "data-tip": "Sheets" });
    pointer("pointerover", a);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    stop?.();
    stop = null;
    expect(chip()).toBeNull();
  });
});

describe("tooltip placing", () => {
  const viewport = { width: 1200, height: 800 };
  const rect = (left: number, top: number, width: number, height: number) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });

  it("goes out from a rail, up from a bottom bar, else below", () => {
    expect(pickTooltipSide(rect(8, 300, 40, 40), viewport)).toBe("right");
    expect(pickTooltipSide(rect(1150, 300, 40, 40), viewport)).toBe("left");
    expect(pickTooltipSide(rect(500, 750, 40, 40), viewport)).toBe("above");
    expect(pickTooltipSide(rect(500, 10, 40, 40), viewport)).toBe("below");
    expect(pickTooltipSide(rect(0, 300, 240, 40), viewport)).toBe("below");
  });

  it("centres the chip on its control, 10px off it above and below as Survey", () => {
    expect(placeTooltip(rect(500, 10, 40, 40), { width: 80, height: 24 }, viewport, "below")).toEqual({
      left: 480,
      top: 60,
    });
    expect(placeTooltip(rect(8, 300, 40, 40), { width: 80, height: 24 }, viewport, "right")).toEqual({
      left: 56,
      top: 308,
    });
  });

  it("keeps the chip on screen", () => {
    expect(placeTooltip(rect(2, 10, 40, 40), { width: 200, height: 24 }, viewport, "below").left).toBe(6);
    expect(placeTooltip(rect(1150, 10, 40, 40), { width: 200, height: 24 }, viewport, "below").left).toBe(994);
  });
});
