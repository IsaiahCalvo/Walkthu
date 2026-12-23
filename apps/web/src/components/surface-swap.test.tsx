// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { MOTION_MS } from "@/lib/motion";
import { swapSurface } from "@/lib/surface-swap";
import { layerPresence, useLayerFadeOver } from "./tab-shell/use-layer-fade-over";

const globals = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const source = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");

type Doc = { startViewTransition?: unknown };

afterEach(() => {
  cleanup();
  delete (document as unknown as Doc).startViewTransition;
  document.documentElement.removeAttribute("data-surface-swap");
});

describe("Home and Settings sections crossfade (KAL-865)", () => {
  beforeEach(() => setReducedMotion(false));

  it("runs the update inside a view transition scoped to the surface, then clears the scope", async () => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const seen: (string | null)[] = [];
    (document as unknown as Doc).startViewTransition = vi.fn((update: () => void) => {
      seen.push(document.documentElement.getAttribute("data-surface-swap"));
      update();
      return { finished };
    });
    const update = vi.fn();
    expect(swapSurface("home", update)).toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["home"]);
    finish();
    await finished;
    await Promise.resolve();
    expect(document.documentElement.hasAttribute("data-surface-swap")).toBe(false);
  });

  it("just runs the update where there are no view transitions, or under Reduce motion", () => {
    const update = vi.fn();
    expect(swapSurface("home", update)).toBe(false);
    expect(update).toHaveBeenCalledTimes(1);

    setReducedMotion(true);
    const start = vi.fn();
    (document as unknown as Doc).startViewTransition = start;
    expect(swapSurface("settings", update)).toBe(false);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("fades only the named surface, opacity only, on the panel time, and leaves the rest of the page as it is", () => {
    expect(globals).toContain(
      'html[data-surface-swap="home"] [data-surface="home"][data-surface-current],\nhtml[data-surface-swap="settings"] [data-surface="settings"][data-surface-current] {\n  view-transition-name: wt-surface;\n}',
    );
    expect(globals).toContain(
      "html[data-surface-swap]::view-transition-old(wt-surface) {\n  animation: wt-surface-out var(--motion-panel) var(--ease-out) both;\n}",
    );
    expect(globals).toContain(
      "html[data-surface-swap]::view-transition-new(wt-surface) {\n  animation: wt-surface-in var(--motion-panel) var(--ease-out) both;\n}",
    );
    expect(globals).toContain("html[data-surface-swap]::view-transition-new(root) {\n  animation: none;\n}");
    for (const name of ["wt-surface-in", "wt-surface-out"]) {
      const frames = globals.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "";
      expect(frames, name).toMatch(/opacity: 0;/);
      expect(frames, name).not.toMatch(/\b(left|right|top|bottom|width|height):/);
    }
  });

  it("marks the one section on screen as the surface, on Home and in Settings", () => {
    const home = source("./upload/home-tab-content.tsx");
    // Settings opens as a dialog over Home (KAL-917), so Home keeps the list
    // section behind it as the surface.
    for (const section of ["templates", "home"]) {
      expect(home).toContain(`data-surface-current={shownSection === "${section}" ? "" : undefined}`);
    }
    // KAL-907 round 5: Home's sections and Settings' sections switch at
    // once, as Survey's do; nothing calls the swap there any more.
    expect(home).not.toContain("swapSurface(");
    const settings = source("./upload/home/settings-view.tsx");
    expect(settings).toContain('data-surface="settings"');
    expect(settings).not.toContain("swapSurface(");
  });
});

function Layers() {
  const [active, setActive] = useState("home");
  const host = useRef<HTMLDivElement>(null);
  const leaving = useLayerFadeOver(active, host);
  return (
    <>
      <button type="button" onClick={() => setActive(active === "home" ? "w1" : "home")}>
        switch
      </button>
      <div ref={host}>
        {["home", "w1"].map((key) => {
          const layer = layerPresence(key, active, leaving);
          return (
            <div
              key={key}
              data-testid={`layer-${key}`}
              data-tab-layer={key}
              style={layer.style}
              aria-hidden={layer.ariaHidden}
              inert={layer.inert}
            />
          );
        })}
      </div>
    </>
  );
}

describe("tab switches fade the new tab in over the old one (KAL-865)", () => {
  let fake: ReturnType<typeof installFakeAnimations>;
  beforeEach(() => {
    setReducedMotion(false);
    vi.useFakeTimers();
    fake = installFakeAnimations();
  });
  afterEach(() => {
    fake.restore();
    vi.useRealTimers();
  });

  it("keeps the old tab drawn, out of reach, under the new one for the panel time", () => {
    render(<Layers />);
    const home = screen.getByTestId("layer-home");
    const w1 = screen.getByTestId("layer-w1");
    expect(w1.style.visibility).toBe("hidden");

    fireEvent.click(screen.getByText("switch"));
    expect(w1.style.visibility).toBe("visible");
    expect(w1.style.zIndex).toBe("1");
    expect(home.style.visibility).toBe("visible");
    expect(home.style.pointerEvents).toBe("none");
    expect(home.getAttribute("aria-hidden")).toBe("true");
    expect(home.hasAttribute("inert")).toBe(true);
    const [fade] = fake.on(w1);
    expect(fade.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fade.options.duration).toBe(MOTION_MS.panel);

    act(() => {
      vi.advanceTimersByTime(MOTION_MS.panel);
    });
    expect(home.style.visibility).toBe("hidden");
    expect(home.hasAttribute("inert")).toBe(false);
    expect(w1.style.zIndex).toBe("");
  });

  it("cuts at once under Reduce motion", () => {
    setReducedMotion(true);
    render(<Layers />);
    fireEvent.click(screen.getByText("switch"));
    expect(screen.getByTestId("layer-home").style.visibility).toBe("hidden");
    expect(fake.calls).toHaveLength(0);
  });

  it("is what the tab shell's layers use", () => {
    const shell = source("./tab-shell/tab-shell.tsx");
    expect(shell).toMatch(/useLayerFadeOver\(\s*activeLayerKey,\s*layersRef,\s*ROUTE_LAYER,/);
    expect(shell).toContain("data-tab-layer={id}");
    expect(shell).toContain("data-tab-layer={ROUTE_LAYER}");
  });
});
