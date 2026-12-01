// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  computeNightlyPillPlacement,
  NightlyBrand,
} from "./nightly-brand";

function rect(left: number, right: number, height = 32): DOMRect {
  return {
    x: left,
    y: 0,
    left,
    right,
    top: 0,
    bottom: height,
    width: Math.max(0, right - left),
    height,
    toJSON: () => ({}),
  } as DOMRect;
}

function setRect(el: Element, left: number, right: number) {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => rect(left, right),
  });
}

function buildTabStrip({
  stripWidth = 1280,
  avatarLeft = 1244,
  tabRights,
  overflowing = false,
}: {
  stripWidth?: number;
  avatarLeft?: number;
  tabRights: number[];
  overflowing?: boolean;
}) {
  const strip = document.createElement("div");
  strip.setAttribute("data-testid", "tab-strip");
  setRect(strip, 0, stripWidth);

  const scroller = document.createElement("div");
  setRect(scroller, 0, avatarLeft);
  Object.defineProperty(scroller, "clientWidth", {
    configurable: true,
    value: avatarLeft,
  });
  Object.defineProperty(scroller, "scrollWidth", {
    configurable: true,
    value: overflowing ? avatarLeft + 200 : avatarLeft,
  });

  const home = document.createElement("button");
  home.setAttribute("data-testid", "tab-pill-home");
  setRect(home, 0, 168);
  scroller.appendChild(home);

  let prevRight = 168;
  for (const right of tabRights) {
    const tab = document.createElement("div");
    tab.setAttribute("data-testid", "tab-pill-walkthrough");
    setRect(tab, prevRight, right);
    scroller.appendChild(tab);
    prevRight = right;
  }

  const avatar = document.createElement("div");
  avatar.setAttribute("data-testid", "avatar-menu");
  setRect(avatar, avatarLeft, avatarLeft + 24);

  strip.appendChild(scroller);
  strip.appendChild(avatar);
  return { strip, scroller };
}

describe("computeNightlyPillPlacement", () => {
  it("stays centered when empty tab-bar space covers viewport center", () => {
    // 1280px with Home + 1 walkthrough tab (ends at 448px).
    expect(
      computeNightlyPillPlacement({
        viewportWidth: 1280,
        pillWidth: 56,
        tabsRight: 448,
        rightBound: 1244,
      }),
    ).toEqual({ kind: "center" });
  });

  it("moves into the empty tab-bar space at 1280px when two tabs reach center (#534)", () => {
    // 1280px with Home (168) + 2 tabs (280 each) -> tabs end at 728px, crossing center (640px).
    const result = computeNightlyPillPlacement({
      viewportWidth: 1280,
      pillWidth: 56,
      tabsRight: 728,
      rightBound: 1244,
    });
    expect(result.kind).toBe("offset");
    if (result.kind === "offset") {
      expect(result.left).toBeGreaterThanOrEqual(728 + 12);
      expect(result.left + 56).toBeLessThanOrEqual(1244 - 12);
    }
  });

  it("hides when open tabs leave no empty room in the tab bar", () => {
    expect(
      computeNightlyPillPlacement({
        viewportWidth: 1280,
        pillWidth: 56,
        tabsRight: 1244,
        rightBound: 1244,
      }),
    ).toEqual({ kind: "hidden" });

    // Narrow desktop (800px) with 2 tabs filling up to 728px and avatar at 764px.
    expect(
      computeNightlyPillPlacement({
        viewportWidth: 800,
        pillWidth: 56,
        tabsRight: 728,
        rightBound: 764,
      }),
    ).toEqual({ kind: "hidden" });
  });
});

describe("NightlyBrand", () => {
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: originalInnerWidth,
    });
    document.body.innerHTML = "";
  });

  it("keeps the top stripe visible everywhere and hides the centered pill over tabs on narrow screens (#426)", () => {
    const { container } = render(<NightlyBrand />);

    const stripe = container.querySelector('[aria-hidden="true"]');
    expect(stripe).not.toBeNull();
    expect(stripe?.className).toContain("h-[3px]");
    expect(stripe?.className).not.toContain("max-sm:hidden");
    expect(stripe?.className).not.toContain("max-md:hidden");

    const badge = screen.getByRole("note", { name: /nightly/i });
    expect(badge.textContent).toBe("Nightly");
    // Desktop centered placement remains intact.
    expect(badge.className).toContain("fixed");
    expect(badge.className).toContain("left-1/2");
    expect(badge.className).toContain("-translate-x-1/2");
    // Phone/narrow screens hide the centered pill when the tab strip or an open
    // walkthrough tab sits under the middle of the top bar.
    expect(badge.className).toContain(
      "max-sm:[html:has([data-testid=tab-strip])_&]:hidden",
    );
    expect(badge.className).toContain(
      "max-md:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden",
    );
    expect(badge.className).toContain(
      "[@media(max-height:640px)]:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden",
    );
  });

  it("moves the pill off the second tab into empty tab-bar space at 1280px and recenters when closed (#534)", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1280,
    });
    const { strip, scroller } = buildTabStrip({
      stripWidth: 1280,
      avatarLeft: 1244,
      tabRights: [448, 728],
    });
    document.body.appendChild(strip);

    render(<NightlyBrand />);

    const badge = screen.getByRole("note", { name: /nightly/i });
    expect(badge.className).not.toContain("left-1/2");
    expect(badge.classList.contains("hidden")).toBe(false);
    const shiftedLeft = Number.parseFloat(badge.style.left);
    expect(shiftedLeft).toBeGreaterThanOrEqual(728 + 12);
    expect(shiftedLeft + 60).toBeLessThanOrEqual(1244 - 12);

    // Closing the second tab frees the viewport center again.
    await act(async () => {
      scroller.lastElementChild?.remove();
    });
    expect(badge.className).toContain("left-1/2");
    expect(badge.style.left).toBe("");
  });

  it("hides the pill when tabs overflow the tab strip at 1280px while keeping the top stripe (#534)", () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1280,
    });
    const { strip } = buildTabStrip({
      stripWidth: 1280,
      avatarLeft: 1244,
      tabRights: [448, 728, 1008, 1288],
      overflowing: true,
    });
    document.body.appendChild(strip);

    const { container } = render(<NightlyBrand />);

    const stripe = container.querySelector('[aria-hidden="true"]');
    expect(stripe).not.toBeNull();
    expect(stripe?.classList.contains("hidden")).toBe(false);

    const badge = screen.getByRole("note", { name: /nightly/i });
    expect(badge.classList.contains("hidden")).toBe(true);
  });

  it("repositions when the tab strip mounts after NightlyBrand", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1280,
    });

    render(<NightlyBrand />);
    const badge = screen.getByRole("note", { name: /nightly/i });
    expect(badge.className).toContain("left-1/2");

    await act(async () => {
      const { strip } = buildTabStrip({
        stripWidth: 1280,
        avatarLeft: 1244,
        tabRights: [448, 728],
      });
      document.body.appendChild(strip);
    });

    expect(badge.className).not.toContain("left-1/2");
    expect(Number.parseFloat(badge.style.left)).toBeGreaterThanOrEqual(728 + 12);
  });
});
