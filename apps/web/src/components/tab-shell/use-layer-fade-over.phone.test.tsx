// @vitest-environment jsdom

import { useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { MOTION_MS } from "@/lib/motion";

const phone = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/phone-layout", () => ({ isPhoneLayout: () => phone.on }));

import { layerPresence, screenSlidingOut, slideBetween, useLayerFadeOver } from "./use-layer-fade-over";

function Layers({ homeDrawn }: { homeDrawn?: boolean }) {
  const [active, setActive] = useState("home");
  const host = useRef<HTMLDivElement>(null);
  const leaving = useLayerFadeOver(active, host, "home", homeDrawn);
  return (
    <>
      {["home", "w1", "w2"].map((key) => (
        <button key={key} type="button" onClick={() => setActive(key)}>
          {`go-${key}`}
        </button>
      ))}
      <div ref={host}>
        {["home", "w1", "w2"].map((key) => {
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

describe("on a phone, Home and a walkthrough slide like two screens (KAL-963)", () => {
  let fake: ReturnType<typeof installFakeAnimations>;
  beforeEach(() => {
    phone.on = true;
    setReducedMotion(false);
    vi.useFakeTimers();
    fake = installFakeAnimations();
  });
  afterEach(() => {
    fake.restore();
    vi.useRealTimers();
    cleanup();
  });

  it("picks push from Home, pop back to Home, and nothing else", () => {
    expect(slideBetween("home", "w1", "home")).toBe("push");
    expect(slideBetween("w1", "home", "home")).toBe("pop");
    expect(slideBetween("w1", "w2", "home")).toBeNull();
    expect(slideBetween("home", "w1")).toBeNull();
    phone.on = false;
    expect(slideBetween("home", "w1", "home")).toBeNull();
  });

  it("keeps a walkthrough on its way back to Home whole until it is gone", () => {
    expect(screenSlidingOut("w1", "home", "home")).toBe("w1");
    expect(screenSlidingOut("home", "w1", "home")).toBeNull();
    expect(screenSlidingOut("w1", "w2", "home")).toBeNull();
    expect(screenSlidingOut(null, "home", "home")).toBeNull();
  });

  it("moves the bottom dock, which stands outside its layer, along with the page", () => {
    render(<Layers />);
    const dock = document.createElement("nav");
    dock.dataset.testid = "phone-viewer-dock";
    dock.dataset.walkthroughId = "w1";
    document.body.append(dock);
    fireEvent.click(screen.getByText("go-w1"));
    expect(fake.on(dock)[0].keyframes[0]).toMatchObject({ transform: "translateX(100%)" });
    fireEvent.click(screen.getByText("go-home"));
    expect(fake.on(dock).at(-1)?.keyframes[1]).toMatchObject({ transform: "translateX(100%)" });
    expect(dock.inert).toBe(true);
    dock.remove();
  });

  it("slides an opened walkthrough in from the right over Home, which drifts left and dims", () => {
    render(<Layers />);
    fireEvent.click(screen.getByText("go-w1"));
    const home = screen.getByTestId("layer-home");
    const w1 = screen.getByTestId("layer-w1");
    const [coming] = fake.on(w1);
    expect(coming.keyframes[0]).toMatchObject({ transform: "translateX(100%)" });
    expect(coming.keyframes[1]).toMatchObject({ transform: "translateX(0)" });
    expect(coming.options.duration).toBe(MOTION_MS.screen);
    const [under] = fake.on(home);
    expect(under.keyframes[1]).toMatchObject({ transform: "translateX(-30%)", opacity: 0.7 });
    expect(home.style.visibility).toBe("visible");

    act(() => {
      vi.advanceTimersByTime(MOTION_MS.screen);
    });
    expect(home.style.visibility).toBe("hidden");
  });

  it("slides it back out to the right on top of Home, which comes back from under it", () => {
    render(<Layers />);
    fireEvent.click(screen.getByText("go-w1"));
    act(() => {
      vi.advanceTimersByTime(MOTION_MS.screen);
    });
    fireEvent.click(screen.getByText("go-home"));
    const home = screen.getByTestId("layer-home");
    const w1 = screen.getByTestId("layer-w1");
    const out = fake.on(w1).at(-1)!;
    expect(out.keyframes[1]).toMatchObject({ transform: "translateX(100%)", zIndex: 2 });
    expect(out.options.duration).toBe(MOTION_MS.screenExit);
    const back = fake.on(home).at(-1)!;
    expect(back.keyframes[0]).toMatchObject({ transform: "translateX(-30%)", opacity: 0.7 });
    expect(back.keyframes[1]).toMatchObject({ transform: "translateX(0)", opacity: 1 });
    expect(w1.style.visibility).toBe("visible");

    act(() => {
      vi.advanceTimersByTime(MOTION_MS.screenExit);
    });
    expect(w1.style.visibility).toBe("hidden");
  });

  it("still fades from one walkthrough to another, and on a desk", () => {
    render(<Layers />);
    fireEvent.click(screen.getByText("go-w1"));
    act(() => {
      vi.advanceTimersByTime(MOTION_MS.screen);
    });
    fireEvent.click(screen.getByText("go-w2"));
    const [fade] = fake.on(screen.getByTestId("layer-w2"));
    expect(fade.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);

    cleanup();
    phone.on = false;
    render(<Layers />);
    fireEvent.click(screen.getByText("go-w1"));
    const [deskFade] = fake.on(screen.getByTestId("layer-w1"));
    expect(deskFade.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  });

  it("fades a walkthrough opened straight from a link, where Home was never on screen", () => {
    render(<Layers homeDrawn={false} />);
    fireEvent.click(screen.getByText("go-w1"));
    const [fade] = fake.on(screen.getByTestId("layer-w1"));
    expect(fade.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    act(() => {
      vi.advanceTimersByTime(MOTION_MS.screen);
    });
    fireEvent.click(screen.getByText("go-home"));
    expect(fake.on(screen.getByTestId("layer-w1")).at(-1)!.keyframes[1]).toMatchObject({ transform: "translateX(100%)" });
  });
});
