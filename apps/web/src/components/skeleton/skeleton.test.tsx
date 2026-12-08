// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  continuesQuietLoading,
  openingLabel,
  QuietLoading,
  resolveQuietLoadingDelay,
} from "./quiet-loading";
import {
  ListRowsSkeleton,
  PanelRowsSkeleton,
  Skeleton,
  SKELETON_SHOW_AFTER_MS,
  SkeletonBlock,
  skeletonWidth,
} from "./skeleton";

afterEach(() => {
  cleanup();
});

const css = readFileSync(join(__dirname, "skeleton.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("Survey's skeletons (KAL-850)", () => {
  it("never shimmers or pulses: blocks are still surface-3 with a 4px radius", () => {
    expect(css).not.toMatch(/shimmer|pulse|linear-gradient/);
    expect(css).toMatch(/\.sk-block \{[^}]*border-radius: 4px;[^}]*var\(--surface-3\)/s);
    expect(css).toMatch(/\.sk-block\.is-paper \{[^}]*12%[^}]*border-radius: 2px;/s);
  });

  // #911: the fade takes the panel time (SUITE-RULES Motion), not 240ms.
  it("waits 300ms, then fades in on the panel time, at once under Reduce motion", () => {
    expect(SKELETON_SHOW_AFTER_MS).toBe(300);
    expect(css).toMatch(
      /\.sk \{[^}]*animation: skIn var\(--motion-panel, 200ms\) var\(--ease-out, ease-out\) both;[^}]*animation-delay: 300ms;/s,
    );
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.sk \{\s*animation-duration: 0ms;/);
  });

  it("announces one status and hides its blocks from screen readers", () => {
    render(
      <Skeleton label="Loading things…">
        <SkeletonBlock w={40} h={9} />
      </Skeleton>,
    );
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Loading things…")).toBeTruthy();
    expect(status.querySelector(".sk-block")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("gives rows fixed widths that never change between renders", () => {
    expect(skeletonWidth(0)).toBe("62%");
    expect(skeletonWidth(10)).toBe("62%");
    expect(skeletonWidth(3, 0.6)).toBe("33%");
  });

  it("draws list and panel rows", () => {
    const { container, rerender } = render(<ListRowsSkeleton rows={3} lead="paper" />);
    expect(container.querySelectorAll(".sk-list-row")).toHaveLength(3);
    expect(container.querySelectorAll(".sk-block.is-paper")).toHaveLength(3);
    rerender(<PanelRowsSkeleton groups={2} />);
    expect(container.querySelectorAll(".sk-panel-row")).toHaveLength(5);
  });
});

describe("Survey's QuietLoading (KAL-850)", () => {
  it("names the file without .pdf", () => {
    expect(openingLabel("Site plan.pdf")).toBe("Opening Site plan…");
    expect(openingLabel("")).toBe("Opening…");
  });

  it("shows the grey bar only for an opening, and only the words otherwise", () => {
    const { container, rerender } = render(<QuietLoading label="Opening Site plan…" />);
    expect(container.querySelector(".quiet-loading-bar")).toBeTruthy();
    rerender(<QuietLoading key="b" label="Loading…" />);
    expect(container.querySelector(".quiet-loading-bar")).toBeNull();
    expect(screen.getByText("Loading…")).toBeTruthy();
  });

  it("matches Survey's bar: 120px, 3px, grey, 1.4s, after 300ms", () => {
    expect(css).toMatch(/\.quiet-loading-bar \{[^}]*width: 120px;[^}]*height: 3px;[^}]*animation-delay: 300ms;/s);
    expect(css).toMatch(/\.quiet-loading-bar::after \{[^}]*var\(--text-2[^}]*quietLoadingBar 1\.4s ease-in-out infinite/s);
    expect(css).toMatch(/\.quiet-loading-text \{[^}]*font-size: 13px;[^}]*color: var\(--text-3\);/s);
  });

  it("keeps one clock across loading steps that follow each other", () => {
    expect(resolveQuietLoadingDelay({ startedAtMs: 0, nowMs: 100 })).toBe(200);
    expect(resolveQuietLoadingDelay({ startedAtMs: 0, nowMs: 500 })).toBe(-200);
    expect(continuesQuietLoading({ mounted: 1, lastGoneAtMs: -Infinity, nowMs: 0 })).toBe(true);
    expect(continuesQuietLoading({ mounted: 0, lastGoneAtMs: 1000, nowMs: 1300 })).toBe(true);
    expect(continuesQuietLoading({ mounted: 0, lastGoneAtMs: 1000, nowMs: 1500 })).toBe(false);
  });

  it("uses CSS classes instead of inline display: flex so viewport CSS can hide it (#479)", () => {
    render(<QuietLoading testId="pdf-opening-progress" label="Opening Site plan…" />);
    const el = screen.getByTestId("pdf-opening-progress");
    expect(el.className).toContain("quiet-loading");
    expect(el.className).toContain("quiet-loading--fill");
    expect(el.style.display).toBe("");
    expect(css).toMatch(/\.quiet-loading \{[^}]*display: flex;/s);
    expect(css).toMatch(/\.quiet-loading--fill \{[^}]*position: absolute;[^}]*inset: 0;/s);
  });
});
