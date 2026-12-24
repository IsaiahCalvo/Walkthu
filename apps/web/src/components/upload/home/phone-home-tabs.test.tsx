// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ phone: true, shell: true }));
vi.mock("./home-pointer", () => ({ useHomePhone: () => env.phone }));
vi.mock("@/lib/native-shell-session", () => ({ inNativeShell: () => env.shell }));

import { PhoneHomeTabs, useHomeTabsNav } from "./phone-home-tabs";
import { PULL_TRIGGER, PullToRefresh, pullDrop } from "./use-pull-to-refresh";

function TabsNavProbe() {
  return <p>{useHomeTabsNav() ? "tabs" : "menu"}</p>;
}

afterEach(() => {
  cleanup();
  env.phone = true;
  env.shell = true;
  vi.useRealTimers();
});

describe("Home's tab bar in Walkthru's phone app (Survey's mobileNav=tabs)", () => {
  it("is the phone app's navigation; the phone web page and a desktop keep theirs", () => {
    render(<TabsNavProbe />);
    expect(screen.getByText("tabs")).toBeTruthy();
    cleanup();
    env.shell = false;
    render(<TabsNavProbe />);
    expect(screen.getByText("menu")).toBeTruthy();
    cleanup();
    env.shell = true;
    env.phone = false;
    render(<TabsNavProbe />);
    expect(screen.getByText("menu")).toBeTruthy();
  });

  it("lists Documents, Projects, Templates and Library, marks the open one, and switches", () => {
    const onChange = vi.fn();
    render(<PhoneHomeTabs section="projects" onChange={onChange} />);
    const tabs = screen.getAllByRole("button");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Documents", "Projects", "Templates", "Library"]);
    expect(tabs[1].getAttribute("aria-current")).toBe("page");
    expect(tabs[0].getAttribute("aria-current")).toBeNull();
    fireEvent.click(tabs[1]);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(tabs[2]);
    expect(onChange).toHaveBeenCalledWith("templates");
  });

  it("reaches the screen's foot under the home indicator, its tabs above it", () => {
    render(<PhoneHomeTabs section="home" onChange={() => {}} />);
    expect(screen.getByTestId("phone-home-tabs").classList.contains("phone-home-tabs")).toBe(true);
    const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");
    const rule = css.slice(css.indexOf("\n.phone-home-tabs {"), css.indexOf("}", css.indexOf("\n.phone-home-tabs {")));
    expect(rule).toContain("margin-bottom: calc(-1 * var(--app-safe-bottom, 0px))");
    expect(rule).toContain("calc(4px + var(--home-tabs-safe) - var(--lower))");
  });
});

function PullHost({ onRefresh }: { onRefresh: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  return (
    <div ref={host} data-testid="host">
      <PullToRefresh hostRef={host} enabled onRefresh={onRefresh} />
      <div data-testid="list" style={{ overflowY: "auto" }}>
        <p data-testid="row">Row</p>
      </div>
    </div>
  );
}

function touch(node: Element, type: string, x: number, y: number) {
  fireEvent[type as "touchStart"](node, {
    touches: type === "touchEnd" ? [] : [{ clientX: x, clientY: y }],
  });
}

describe("Pull to refresh on a phone's Home", () => {
  it("brings the spinner down at half the pull, never past 80px", () => {
    expect(pullDrop(-20)).toBe(0);
    expect(pullDrop(40)).toBe(20);
    expect(pullDrop(400)).toBe(80);
  });

  it("refreshes when let go past the trigger, and the list follows the finger", () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn();
    render(<PullHost onRefresh={onRefresh} />);
    const row = screen.getByTestId("row");
    const list = screen.getByTestId("list");
    touch(row, "touchStart", 100, 100);
    touch(row, "touchMove", 100, 140);
    touch(row, "touchMove", 100, 100 + 8 + PULL_TRIGGER * 2 + 4);
    expect(list.style.transform).toMatch(/translateY\(5\dpx\)/);
    touch(row, "touchEnd", 0, 0);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("home-pull-refresh").hasAttribute("data-refreshing")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(screen.getByTestId("home-pull-refresh").hasAttribute("data-refreshing")).toBe(false);
    expect(list.style.transform).toBe("");
  });

  it("does nothing for a short pull, a sideways swipe, or a list scrolled down", () => {
    const onRefresh = vi.fn();
    render(<PullHost onRefresh={onRefresh} />);
    const row = screen.getByTestId("row");
    touch(row, "touchStart", 100, 100);
    touch(row, "touchMove", 100, 150);
    touch(row, "touchEnd", 0, 0);
    touch(row, "touchStart", 100, 100);
    touch(row, "touchMove", 220, 130);
    touch(row, "touchMove", 300, 300);
    touch(row, "touchEnd", 0, 0);
    const list = screen.getByTestId("list");
    list.scrollTop = 40;
    Object.defineProperty(list, "scrollTop", { value: 40, configurable: true });
    touch(row, "touchStart", 100, 100);
    touch(row, "touchMove", 100, 400);
    touch(row, "touchEnd", 0, 0);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
