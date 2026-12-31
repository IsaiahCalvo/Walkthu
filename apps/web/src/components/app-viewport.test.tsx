// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppViewport, measureKeyboardInset } from "./app-viewport";

class VisibleViewport extends EventTarget {
  width = 1280;
  height = 782;
  offsetLeft = 0;
  offsetTop = 0;
  scale = 1;
}

describe("AppViewport", () => {
  let viewport: VisibleViewport;
  let frames: FrameRequestCallback[];
  const value = (name: string) => document.documentElement.style.getPropertyValue(`--app-viewport-${name}`);
  const paint = () => act(() => { const pending = frames.splice(0); pending.forEach(frame => frame(0)); });

  beforeEach(() => {
    viewport = new VisibleViewport(); frames = [];
    vi.stubGlobal("visualViewport", viewport);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => { frames.push(callback); return frames.length; });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("uses Safari's visible height rather than the full layout height", () => {
    vi.stubGlobal("innerHeight", 960);
    render(<AppViewport>Workspace</AppViewport>);
    expect(value("height")).toBe("782px");
    expect(value("width")).toBe("1280px");
  });

  it("tracks browser bars, rotation and split view without replacing the workspace", () => {
    render(<AppViewport><textarea aria-label="Notes" defaultValue="Keep this draft" /></AppViewport>);
    const notes = screen.getByLabelText("Notes");
    viewport.width = 640; viewport.height = 700;
    viewport.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("orientationchange"));
    expect(frames).toHaveLength(1); paint();
    expect(value("height")).toBe("700px");
    expect(value("width")).toBe("640px");
    expect(screen.getByLabelText("Notes")).toBe(notes);
  });

  it("takes a turned phone's size at once, before the others that listen measure themselves", () => {
    render(<AppViewport>Workspace</AppViewport>);
    let read = "";
    const listener = () => { read = value("width") + " " + value("height"); };
    window.addEventListener("resize", listener);
    vi.stubGlobal("innerWidth", 852); vi.stubGlobal("innerHeight", 393);
    viewport.width = 852; viewport.height = 393;
    window.dispatchEvent(new Event("resize"));
    window.removeEventListener("resize", listener);
    expect(read).toBe("852px 393px");
    paint();
    expect(value("height")).toBe("393px");
  });

  it("follows keyboard height and Safari's viewport pan, then restores the bounds", () => {
    render(<AppViewport>Workspace</AppViewport>);
    viewport.height = 420; viewport.offsetTop = 180; viewport.offsetLeft = 12;
    viewport.dispatchEvent(new Event("resize")); viewport.dispatchEvent(new Event("scroll")); paint();
    expect(value("height")).toBe("420px");
    expect(value("top")).toBe("180px");
    expect(value("left")).toBe("12px");
    viewport.height = 782; viewport.offsetTop = 0; viewport.offsetLeft = 0;
    window.dispatchEvent(new Event("pageshow")); paint();
    expect(value("height")).toBe("782px"); expect(value("top")).toBe("0px");
  });

  it("keeps the shell's full height under the keyboard, so the plan never refits (KAL-970)", () => {
    vi.stubGlobal("innerHeight", 782);
    render(<AppViewport>Workspace</AppViewport>);
    viewport.height = 420; viewport.dispatchEvent(new Event("resize")); paint();
    expect(value("height")).toBe("420px");
    expect(document.documentElement.style.getPropertyValue("--app-shell-height")).toBe("782px");
    expect(document.documentElement.style.getPropertyValue("--keyboard-inset")).toBe("362px");
    viewport.height = 782; viewport.dispatchEvent(new Event("resize")); paint();
    expect(document.documentElement.style.getPropertyValue("--app-shell-height")).toBe("782px");
    expect(document.documentElement.style.getPropertyValue("--keyboard-inset")).toBe("0px");
  });

  it("marks the page while the on-screen keyboard is up, and only then (KAL-931 P2)", () => {
    vi.stubGlobal("innerHeight", 782);
    render(<AppViewport>Workspace</AppViewport>);
    expect(document.documentElement.hasAttribute("data-keyboard-open")).toBe(false);
    viewport.height = 420; viewport.dispatchEvent(new Event("resize")); paint();
    expect(document.documentElement.getAttribute("data-keyboard-open")).toBe("true");
    // A URL bar collapsing is not a keyboard.
    viewport.height = 740; viewport.dispatchEvent(new Event("resize")); paint();
    expect(document.documentElement.hasAttribute("data-keyboard-open")).toBe(false);
    cleanup();
    expect(document.documentElement.hasAttribute("data-keyboard-open")).toBe(false);
  });

  describe("told by the phone app how much the keyboard covers (Android)", () => {
    const root = document.documentElement;
    const read = (name: string) => root.style.getPropertyValue(name);
    const tell = (height: number) =>
      act(() => { window.dispatchEvent(new CustomEvent("walkthru-native-shell", { detail: { v: 1, type: "keyboard", height } })); });
    beforeEach(() => { vi.stubGlobal("innerHeight", 839); viewport.height = 839; });

    it("keeps the shell's height and gives sheets the strip above the keys", () => {
      const placed = vi.fn();
      viewport.addEventListener("resize", placed);
      render(<AppViewport><input aria-label="Name" /></AppViewport>);
      screen.getByLabelText("Name").focus();
      tell(312);
      expect(value("height")).toBe("527px");
      expect(read("--app-shell-height")).toBe("839px");
      expect(read("--keyboard-inset")).toBe("312px");
      expect(read("--phone-keyboard-inset")).toBe("312px");
      expect(root.getAttribute("data-keyboard-open")).toBe("true");
      expect(placed).toHaveBeenCalled();
      tell(0);
      expect(value("height")).toBe("839px");
      expect(read("--phone-keyboard-inset")).toBe("");
      expect(root.hasAttribute("data-keyboard-open")).toBe(false);
    });

    it("never takes the keyboard off twice where the web engine knows it too", () => {
      render(<AppViewport><input aria-label="Name" /></AppViewport>);
      screen.getByLabelText("Name").focus();
      viewport.height = 527; viewport.dispatchEvent(new Event("resize")); paint();
      tell(296);
      expect(value("height")).toBe("527px");
      expect(read("--app-shell-height")).toBe("839px");
    });

    it("never takes it off twice where the phone made the page shorter itself", () => {
      render(<AppViewport><input aria-label="Name" /></AppViewport>);
      screen.getByLabelText("Name").focus();
      vi.stubGlobal("innerHeight", 527); viewport.height = 527;
      window.dispatchEvent(new Event("resize")); paint();
      tell(312);
      expect(value("height")).toBe("527px");
      expect(read("--phone-keyboard-inset")).toBe("");
    });
  });

  it("measures the keyboard from the layout and visible heights", () => {
    expect(measureKeyboardInset({ innerHeight: 844, visualViewport: { height: 508, offsetTop: 0, scale: 1 } })).toBe(336);
    expect(measureKeyboardInset({ innerHeight: 844, visualViewport: { height: 800, offsetTop: 0, scale: 1 } })).toBe(0);
    expect(measureKeyboardInset({ innerHeight: 844, visualViewport: { height: 400, offsetTop: 0, scale: 2 } })).toBe(0);
    expect(measureKeyboardInset({ innerHeight: 844, visualViewport: null })).toBe(0);
  });

  it("keeps the layout stable during native page zoom", () => {
    render(<AppViewport>Workspace</AppViewport>);
    viewport.scale = 2; viewport.width = 640; viewport.height = 391;
    viewport.dispatchEvent(new Event("resize")); paint();
    expect(value("height")).toBe("782px"); expect(value("width")).toBe("1280px");
    viewport.scale = 1; viewport.width = 768; viewport.height = 900;
    viewport.dispatchEvent(new Event("resize")); paint();
    expect(value("height")).toBe("900px");
  });

  it("ignores a transient empty viewport during a device change", () => {
    render(<AppViewport>Workspace</AppViewport>);
    viewport.height = 0; viewport.dispatchEvent(new Event("resize")); paint();
    expect(value("height")).toBe("782px");
  });

  it("uses window bounds when the browser has no visual viewport API", () => {
    vi.stubGlobal("visualViewport", undefined);
    vi.stubGlobal("innerWidth", 900); vi.stubGlobal("innerHeight", 650);
    render(<AppViewport>Workspace</AppViewport>);
    expect(value("width")).toBe("900px"); expect(value("height")).toBe("650px");
    vi.stubGlobal("innerHeight", 500); window.dispatchEvent(new Event("resize")); paint();
    expect(value("height")).toBe("500px");
  });

  it("focuses a field without WebKit's own scroll on an iPhone, and only there (KAL-966)", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(max-width: 767px)", media: query }));
    const { unmount } = render(<AppViewport><input aria-label="Name" /></AppViewport>);
    screen.getByLabelText("Name").focus();
    expect(focus).toHaveBeenLastCalledWith(expect.objectContaining({ preventScroll: true }));
    unmount();
    focus.mockClear();
    screen.queryByLabelText("Name")?.focus();
    document.body.focus();
    expect(focus).not.toHaveBeenCalledWith(expect.objectContaining({ preventScroll: true }));
  });

  it("leaves focus alone off Apple touch devices", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    render(<AppViewport><input aria-label="Name" /></AppViewport>);
    screen.getByLabelText("Name").focus();
    expect(focus).not.toHaveBeenCalledWith(expect.objectContaining({ preventScroll: true }));
  });

  it("removes its listeners and pending frame on unmount", () => {
    const { unmount } = render(<AppViewport>Workspace</AppViewport>);
    viewport.dispatchEvent(new Event("resize")); unmount(); paint();
    expect(value("height")).toBe("");
    viewport.dispatchEvent(new Event("resize")); window.dispatchEvent(new Event("resize"));
    expect(frames).toHaveLength(0);
  });
});
