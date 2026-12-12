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
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { createFavoriteToolsStore } from "./favorite-tools-store";
import { ColourCluster, EndsPill, LineStylePill, WidthPill } from "./markup-style-controls";

afterEach(() => {
  cleanup();
});

const markupChromeCss = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
const viewerToolbarSrc = readFileSync(join(__dirname, "viewer-toolbar.tsx"), "utf8");
const deviceTrySrc = readFileSync(join(__dirname, "../device/device-try.tsx"), "utf8");

describe("Phone viewer 44px touch targets and collapsed side rails (#411, #372)", () => {
  it("gives top-bar, rail, Start, and zoom controls 44px phone/coarse targets (#411)", () => {
    expect(TOP_BAR_BUTTON).toContain("max-sm:h-11");
    expect(TOP_BAR_BUTTON).toContain("max-sm:w-11");
    expect(SIDE_STRIP_BUTTON).toContain("max-sm:h-11");
    expect(SIDE_STRIP_BUTTON).toContain("max-sm:min-w-[44px]");
    expect(SIDE_PANEL_CLOSE).toContain("max-sm:h-11");
    expect(SIDE_PANEL_CLOSE).toContain("max-sm:w-11");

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
    expect(startBtn.className).toContain("max-sm:h-11");
    expect(screen.getByRole("button", { name: "Zoom in" }).className).toContain("max-sm:h-11");
    expect(screen.getByRole("button", { name: "Zoom out" }).className).toContain("max-sm:h-11");
  });

  it("gives the dock Move pinned tools handle >=44x44px phone/coarse sizing (#411)", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [{ id: "fav-pen", tool: "pen", label: "Pen" }],
    });
    render(
      <FavoriteToolsDock
        activeTool="pen"
        onToolChange={() => {}}
        selectedNodeTypeId={null}
        onNodeTypeChange={() => {}}
        store={store}
      />,
    );

    const handle = screen.getByRole("button", { name: "Move pinned tools" });
    expect(handle.className).toContain("max-sm:h-11");
    expect(handle.className).toContain("max-sm:w-11");
    expect(handle.className).toContain("pointer-coarse:h-11");
    expect(handle.className).toContain("pointer-coarse:w-11");
  });

  it("gives the /try viewer top Files button and bar >=44px phone/coarse sizing (#411)", () => {
    const filesButtonBlock = deviceTrySrc.match(/onClick=\{closeFile\}[\s\S]{0,300}Files/);
    expect(filesButtonBlock?.[0]).toContain("max-sm:h-11");
    expect(filesButtonBlock?.[0]).toContain("max-sm:min-w-[44px]");
    expect(filesButtonBlock?.[0]).toContain("pointer-coarse:h-11");
    expect(filesButtonBlock?.[0]).toContain("pointer-coarse:min-w-[44px]");
    expect(deviceTrySrc).toContain("max-sm:h-12");
    expect(deviceTrySrc).toContain("pointer-coarse:h-12");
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
      /@media screen and \(max-device-width: 599px\), screen and \(max-device-height: 599px\), \(pointer: coarse\) \{[\s\S]*?\n\}/,
    )?.[0];
    expect(phoneTouchMedia).toBeTruthy();
    expect(phoneTouchMedia).toMatch(/\.chrome-pill \{[^}]*height: 44px;[^}]*min-height: 44px;/s);
    expect(phoneTouchMedia).toMatch(/\.quick-style__dot,\s*\.quick-style__swatch \{[^}]*width: 44px;[^}]*height: 44px;/s);
    expect(phoneTouchMedia).toMatch(/\.quick-style__dot\.hero-swatch \.quick-style__dot-fill\.hero-swatch__fill \{[^}]*width: 20px !important;[^}]*height: 20px !important;/s);

    const subRowBlock = viewerToolbarSrc.match(/data-testid="viewer-tool-subrow"[\s\S]{0,250}/)?.[0];
    expect(subRowBlock).toContain("max-sm:h-12");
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
