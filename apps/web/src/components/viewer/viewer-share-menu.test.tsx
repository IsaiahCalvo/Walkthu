// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerShareMenu } from "./viewer-share-menu";
import { ViewerSaveBackProvider } from "./viewer-save-back";

const hooks = vi.hoisted(() => ({ saveBack: [] as boolean[], sheet: [] as boolean[] }));
vi.mock("./use-floor-save-back", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./use-floor-save-back")>();
  return {
    ...actual,
    useFloorSaveBack: (args: Parameters<typeof actual.useFloorSaveBack>[0]) => {
      hooks.saveBack.push(args.enabled);
      return actual.useFloorSaveBack(args);
    },
  };
});
vi.mock("./use-node-sheet-sync", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./use-node-sheet-sync")>();
  return {
    ...actual,
    useNodeSheetSync: (args: Parameters<typeof actual.useNodeSheetSync>[0]) => {
      hooks.sheet.push(args.enabled);
      return actual.useNodeSheetSync(args);
    },
  };
});

vi.mock("./pdf-export-button", () => ({
  PdfExportButton: ({ mode }: { mode?: "download" | "print" }) => (
    <button type="button">{mode === "print" ? "Print" : "Download PDF"}</button>
  ),
}));

vi.mock("./share-modal", () => ({
  ShareModal: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">Share dialog</div> : null,
}));

afterEach(() => {
  cleanup();
});

describe("saving back and the Excel sync run with the viewer, once (KAL-934)", () => {
  it("run in the viewer even when no Share menu is drawn", () => {
    hooks.saveBack.length = 0;
    hooks.sheet.length = 0;
    render(
      <ViewerSaveBackProvider walkthroughId="w" title="Plan" floors={[]} activeFloorId={null}>
        <div />
      </ViewerSaveBackProvider>,
    );
    expect(hooks.saveBack).toContain(true);
    expect(hooks.sheet).toContain(true);
  });

  it("a Share menu inside the viewer reads them and runs no copy of its own", () => {
    hooks.saveBack.length = 0;
    hooks.sheet.length = 0;
    render(
      <ViewerSaveBackProvider walkthroughId="w" title="Plan" floors={[]} activeFloorId={null}>
        <ViewerShareMenu walkthroughId="w" title="Plan" floors={[]} activeFloorId={null} />
      </ViewerSaveBackProvider>,
    );
    // One enabled copy per render (the viewer's); the menu's own copies stay off.
    const renders = hooks.saveBack.length / 2;
    expect(hooks.saveBack.filter(Boolean)).toHaveLength(renders);
    expect(hooks.sheet.filter(Boolean)).toHaveLength(hooks.sheet.length / 2);
  });
});

describe("ViewerShareMenu", () => {
  it("on the phone rail opens beside its button, bottom edges lined up, and slides from the rail", () => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    render(
      <ViewerShareMenu walkthroughId="w" title="Plan" floors={[]} activeFloorId={null} placement="rail" />,
    );
    const button = screen.getByRole("button", { name: "Share or export" });
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 650, 44, 44));
    // Survey's 28px rail chip, its pad filling the slot (phone-rail.css).
    expect(button.className).toContain("h-7 w-7");
    expect(button.className).toContain("phone-rail-chip");
    fireEvent.click(button);
    const menu = screen.getByRole("menu", { name: "Share or export" });
    expect(menu.dataset.placement).toBe("rail");
    expect(menu.dataset.menuMotion).toBe("right");
    expect(menu.className).toContain("fixed");
    expect(menu.className).toContain("phone-rail-menu");
    expect(menu.style.bottom).toBe("150px");
    expect(menu.style.left).toContain("39px");
  });

  it("on the phone rail, the back gesture closes the Share dialog it opened", async () => {
    render(
      <ViewerShareMenu walkthroughId="w" title="Plan" floors={[]} activeFloorId={null} placement="rail" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Share walkthrough" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    resetBackLayersForTests();
  });

  it("fades its foot while more rows sit below, on a phone held sideways (#729)", () => {
    const proto = HTMLElement.prototype;
    const client = vi.spyOn(proto, "clientHeight", "get").mockReturnValue(280);
    const full = vi.spyOn(proto, "scrollHeight", "get").mockReturnValue(420);
    try {
      render(<ViewerShareMenu walkthroughId="w" title="Plan" floors={[]} activeFloorId={null} />);
      fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
      const fade = screen.getByTestId("share-menu-more-below");
      expect(fade.dataset.shown).toBe("true");
      const menu = screen.getByRole("menu", { name: "Share or export" });
      menu.scrollTop = 140;
      fireEvent.scroll(menu);
      expect(fade.dataset.shown).toBe("false");
    } finally {
      client.mockRestore();
      full.mockRestore();
    }
  });

  it("drops down from the top bar by default", () => {
    render(<ViewerShareMenu walkthroughId="w" title="Plan" floors={[]} activeFloorId={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    const menu = screen.getByRole("menu", { name: "Share or export" });
    expect(menu.className).toContain("top-full");
    expect(menu.style.bottom).toBe("");
  });

  it("opens one share menu with share and download choices", () => {
    render(
      <ViewerShareMenu
        walkthroughId="777cbb40-4cf8-464e-8c50-34b9e9799ad4"
        title="Plan"
        floors={[]}
        activeFloorId={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print" })).toBeTruthy();

    fireEvent.click(
      screen.getByRole("menuitem", { name: "Share walkthrough" }),
    );
    expect(screen.getByRole("dialog").textContent).toBe("Share dialog");
  });

  it("offers the node list as a download", () => {
    render(
      <ViewerShareMenu
        walkthroughId="w 1"
        title="Plan"
        floors={[]}
        activeFloorId={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    const link = screen.getByRole("menuitem", { name: "Download node list" });
    expect(link.getAttribute("href")).toBe("/api/walkthroughs/w%201/node-list");
    expect(link.hasAttribute("download")).toBe(true);
  });

  // Muse, 2026-11-25: the open menu sat over the Notes panel's formatting
  // toolbar. An open menu hangs over what is under it, above every panel, as
  // Survey's AnchoredPopover does; it must go away the moment you reach for
  // that toolbar, so the two never stay on top of each other.
  it("closes when you press in the Notes panel or press Escape", () => {
    render(
      <>
        <ViewerShareMenu
          walkthroughId="w-1"
          title="Plan"
          floors={[]}
          activeFloorId={null}
        />
        <div role="toolbar" aria-label="Notes formatting">
          <button type="button">Bold</button>
        </div>
      </>,
    );
    const open = () =>
      fireEvent.click(screen.getByRole("button", { name: "Share or export" }));

    open();
    expect(screen.queryByRole("menu", { name: "Share or export" })).toBeTruthy();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Bold" }));
    expect(screen.queryByRole("menu", { name: "Share or export" })).toBeNull();

    open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Share or export" })).toBeNull();
  });
});
