// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOP_BAR_BUTTON } from "./top-bar-button";
import { SIDE_PANEL_CLOSE, SIDE_STRIP_BUTTON } from "./side-rail-look";
import { RecordingToggleView } from "./recording-toggle-view";
import { ZoomPercentControl } from "./zoom-percent-control";
import { GlobalWorkspaceRail } from "./pin-layer/global-workspace-rail";
import { ColourCluster, EndsPill, LineStylePill, WidthPill } from "./markup-style-controls";

afterEach(() => {
  cleanup();
});

const markupChromeCss = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
const viewerToolbarSrc = readFileSync(join(__dirname, "viewer-toolbar.tsx"), "utf8");
const guestHomeSrc = readFileSync(join(__dirname, "../device/guest-home.tsx"), "utf8");
const tabStripSrc = readFileSync(join(__dirname, "../tab-shell/tab-strip.tsx"), "utf8");

describe("Phone viewer 44px touch targets and collapsed side rails (#411, #372)", () => {
  it("gives top-bar, rail, Start, and zoom controls 44px phone/coarse targets (#411)", () => {
    expect(TOP_BAR_BUTTON).toContain("phone:h-11");
    expect(TOP_BAR_BUTTON).toContain("phone:w-11");
    expect(SIDE_STRIP_BUTTON).toContain("phone:h-11");
    expect(SIDE_STRIP_BUTTON).toContain("phone:min-w-[44px]");
    expect(SIDE_PANEL_CLOSE).toContain("phone:h-11");
    expect(SIDE_PANEL_CLOSE).toContain("phone:w-11");

    render(
      <>
        <RecordingToggleView
          isRecording={false}
          isPaused={false}
          displayedLevel={0}
          elapsedMs={0}
          isPending={false}
          isUploading={false}
          error={null}
          onStart={() => {}}
          onPause={() => {}}
          onResume={() => {}}
          onStop={() => {}}
        />
        <ZoomPercentControl
          percentValue={100}
          railOpen={false}
          onZoomIn={() => {}}
          onZoomOut={() => {}}
          onZoomPercentChange={() => {}}
        />
      </>,
    );

    const startBtn = screen.getByRole("button", { name: "Start" });
    expect(startBtn.className).toContain("phone:h-11");
    expect(screen.getByRole("button", { name: "Zoom in" }).className).toContain("phone:h-11");
    expect(screen.getByRole("button", { name: "Zoom out" }).className).toContain("phone:h-11");
  });

  it("gives an open file's tab strip 44px touch targets with no account too (#411, KAL-1001)", () => {
    // The Files button is gone: a file on this device opens as a tab, in the
    // strip a signed-in walk has, and its pills wear one touch size.
    expect(guestHomeSrc).toContain("<TabStrip");
    expect(tabStripSrc).toMatch(/pointer-coarse:h-11[^"]*max-md:h-11/);
  });

  it("gives colour swatches and Width / Style / Endings pickers >=44px phone/coarse targets (#411)", () => {
    render(
      <>
        <ColourCluster tool="line" color="#ff0000" opacity={1} onChange={() => {}} />
        <ColourCluster tool="shape-rect" color="#ff0000" opacity={1} swatch hasFill onChange={() => {}} />
        <WidthPill value={2} onChange={() => {}} />
        <LineStylePill value="solid" onChange={() => {}} />
        <EndsPill start="none" end="solidTriangle" onChange={() => {}} />
      </>,
    );

    const redSwatch = screen.getByRole("button", { name: "Red" });
    const customSwatch = screen.getByRole("button", { name: "Custom color" });
    const paintSwatch = screen.getByRole("button", { name: "Border and fill colors" });
    expect(redSwatch.className).toContain("quick-style__dot");
    expect(customSwatch.className).toContain("quick-style__dot");
    expect(paintSwatch.className).toContain("quick-style__swatch");

    const widthPill = screen.getByTestId("markup-width-pill");
    const stylePill = screen.getByTestId("markup-style-pill");
    const endsPill = screen.getByTestId("markup-ends-pill");
    expect(widthPill.className).toContain("chrome-pill");
    expect(stylePill.className).toContain("chrome-pill");
    expect(endsPill.className).toContain("chrome-pill");

    const phoneTouchMedia = markupChromeCss.match(
      /@media screen and \(max-device-width: 599px\) and \(pointer: coarse\), screen and \(max-device-height: 599px\) and \(pointer: coarse\), screen and \(max-device-width: 599px\) and \(hover: none\), screen and \(max-device-height: 599px\) and \(hover: none\), screen and \(max-device-width: 599px\) and \(any-pointer: coarse\) and \(max-device-aspect-ratio: 5\/9\), screen and \(max-device-height: 599px\) and \(any-pointer: coarse\) and \(min-device-aspect-ratio: 9\/5\), \(pointer: coarse\) \{[\s\S]*?\n\}/,
    )?.[0];
    expect(phoneTouchMedia).toBeTruthy();
    expect(phoneTouchMedia).toMatch(/\.chrome-pill \{[^}]*height: 44px;[^}]*min-height: 44px;/s);
    expect(phoneTouchMedia).toMatch(/\.quick-style__dot,\s*\.quick-style__swatch \{[^}]*width: 44px;[^}]*height: 44px;/s);
    expect(phoneTouchMedia).toMatch(/\.quick-style__dot\.hero-swatch \.quick-style__dot-fill\.hero-swatch__fill \{[^}]*width: 20px !important;[^}]*height: 20px !important;/s);

    const subRowBlock = viewerToolbarSrc.match(/data-testid="viewer-tool-subrow"[\s\S]{0,340}/)?.[0];
    expect(subRowBlock).toContain("phone:h-12");
    expect(subRowBlock).toContain("pointer-coarse:h-12");
  });

  it("closes the open right rail on the back gesture, on a phone", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-device-width: 599px"),
      addEventListener() {},
      removeEventListener() {},
    }));
    const onOpenChange = vi.fn();
    render(
      <GlobalWorkspaceRail open activeTab="notes" onOpenChange={onOpenChange} onSelectTab={() => {}}>
        <div>Notes body</div>
      </GlobalWorkspaceRail>,
    );
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    resetBackLayersForTests();
    vi.unstubAllGlobals();
  });

  it("hides the closed right workspace rail on phone behind a 44x44px toggle button (#372)", () => {
    const onOpenChange = vi.fn();
    render(
      <GlobalWorkspaceRail
        open={false}
        activeTab="notes"
        onOpenChange={onOpenChange}
        onSelectTab={() => {}}
      >
        <div>Notes body</div>
      </GlobalWorkspaceRail>,
    );

    const aside = screen.getByTestId("global-workspace-panel");
    expect(aside.className).toContain("phone:hidden");

    const toggle = screen.getByTestId("phone-right-rail-toggle");
    expect(toggle.className).toContain("h-11");
    expect(toggle.className).toContain("w-11");
    fireEvent.click(toggle);
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});

describe("Side panel buttons work with one press (KAL-1065)", () => {
  it("lets their press through while a menu's field has focus", () => {
    for (const file of ["floor-rail.tsx", "pin-layer/global-workspace-rail.tsx"]) {
      expect(readFileSync(join(__dirname, file), "utf8"), file).toMatch(
        /aria-label=\{tab\.label\}\s+aria-pressed=\{isOpen\}[\s\S]{0,260}data-dismiss-opener="true"/,
      );
    }
  });

  it("and so does every tool button's", () => {
    const toolbar = readFileSync(join(__dirname, "viewer-toolbar.tsx"), "utf8");
    const tools = toolbar.match(/<button\b[\s\S]*?>\n/g)!.filter((button) => /data-tool=|activeGroup === "\w+"\}/.test(button) && !button.includes("Back to tool groups"));
    expect(tools.length).toBeGreaterThanOrEqual(9);
    for (const button of tools) expect(button).toContain('data-tool-switch="true"');
  });
});
