// @vitest-environment jsdom
// KAL-948: on a phone the tools leave the top bar for the left rail, as
// Survey's phone rail holds them (MobilePdfViewerChrome.jsx
// MobilePdfViewerToolRail: Pan, Select, the groups, then the open group's
// tools), and the top bar is Survey's one phone row. A desk keeps its bar.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backLayerCount, resetBackLayersForTests } from "@/lib/back-layer";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerToolbar } from "./viewer-toolbar";
import { revealRailTools } from "./use-scroll-edge-fade";

const phone = vi.hoisted(() => ({ on: true }));
vi.mock("./use-phone-width", () => ({
  PHONE_WIDTH_QUERY: "(max-width: 599px)",
  isPhoneWidth: () => phone.on,
  usePhoneWidth: () => phone.on,
}));

let railBox: HTMLDivElement;

const picked = vi.fn();

function renderToolbar(activeTool: Parameters<typeof ViewerToolbar>[0]["activeTool"], withRail = true) {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}>
      <ViewerToolbar
        activeTool={activeTool}
        onToolChange={picked}
        actions={<span data-testid="actions" />}
        phoneToolRail={withRail ? railBox : undefined}
      />
    </ViewerActiveStateProvider>,
  );
}

beforeEach(() => {
  picked.mockClear();
  phone.on = true;
  railBox = document.createElement("div");
  railBox.dataset.testid = "rail-box";
  document.body.appendChild(railBox);
});

afterEach(() => {
  cleanup();
  railBox.remove();
  resetBackLayersForTests();
});

describe("on a phone with the rail's tool column", () => {
  it("draws Pan, Select, Node and the groups in the rail, not in the top bar", () => {
    renderToolbar("pan");
    const toolbar = screen.getByTestId("viewer-toolbar");
    expect(toolbar.hasAttribute("data-tools-in-rail")).toBe(true);
    expect(within(toolbar).queryByTestId("viewer-tool-row")).toBeNull();
    const row = within(railBox).getByTestId("viewer-tool-row");
    for (const name of ["Draw", "Shapes", "Text", "Measure", "Insert"]) {
      expect(within(row).getByRole("button", { name })).toBeTruthy();
    }
    // One column: the groups stand one under the next.
    expect(row.className).toContain("flex-col");
    const scroller = row.parentElement!;
    expect(scroller.className).toContain("viewer-tool-row-scroller--rail");
    expect(scroller.className).toContain("overflow-y-auto");
    expect(scroller.className).toContain("overflow-x-hidden");
    // Undo, Redo and the bar's own actions stay in the top bar.
    expect(within(toolbar).getByRole("button", { name: "Undo" })).toBeTruthy();
    expect(within(toolbar).getByTestId("actions")).toBeTruthy();
  });

  it("puts an open group's tools under the groups, with no back button (nothing scrolls sideways)", () => {
    renderToolbar("pen");
    const strip = within(railBox).getByTestId("viewer-set-tools");
    expect(within(strip).getByRole("button", { name: /pen/i })).toBeTruthy();
    expect(within(railBox).queryByRole("button", { name: "Back to tool groups" })).toBeNull();
    fireEvent.click(within(railBox).getByRole("button", { name: "Shapes" }));
    expect(within(railBox).getByTestId("viewer-set-tools")).toBeTruthy();
  });

  it("Android's Back folds the open group's tools and keeps the tool; a tap on the group brings them back (KAL-1018)", async () => {
    renderToolbar("pen");
    expect(backLayerCount()).toBe(1);
    await act(async () => {
      window.history.back();
      await new Promise((done) => setTimeout(done, 30));
    });
    expect(within(railBox).queryByTestId("viewer-set-tools")).toBeNull();
    expect(picked).not.toHaveBeenCalled();
    expect(backLayerCount()).toBe(0);
    fireEvent.click(within(railBox).getByRole("button", { name: "Draw" }));
    expect(within(railBox).getByTestId("viewer-set-tools")).toBeTruthy();
    expect(picked).not.toHaveBeenCalled();
  });

  it("shuts the open group and goes back to Pan on a second tap, as Survey's rail (KAL-1018)", () => {
    renderToolbar("pen");
    fireEvent.click(within(railBox).getByRole("button", { name: "Draw" }));
    expect(picked).toHaveBeenCalledWith("pan");
  });

  it("opens the rail tools' tips to the right, and Undo's below (KAL-948)", () => {
    renderToolbar("pan");
    const tipOf = (name: string, root: HTMLElement) =>
      within(root).getByRole("button", { name }).closest("[data-tip]")?.getAttribute("data-tip-side");
    expect(tipOf("Draw", railBox)).toBe("right");
    expect(tipOf("Undo", screen.getByTestId("viewer-toolbar"))).toBe("below");
  });

  it("keeps the tools in the top bar when no rail is given", () => {
    renderToolbar("pan", false);
    const toolbar = screen.getByTestId("viewer-toolbar");
    expect(toolbar.hasAttribute("data-tools-in-rail")).toBe(false);
    expect(within(toolbar).getByTestId("viewer-tool-row")).toBeTruthy();
    expect(within(railBox).queryByTestId("viewer-tool-row")).toBeNull();
  });
});

describe("on a desk", () => {
  it("keeps the tools in the top bar even with a rail box", () => {
    phone.on = false;
    renderToolbar("pan");
    const toolbar = screen.getByTestId("viewer-toolbar");
    expect(toolbar.hasAttribute("data-tools-in-rail")).toBe(false);
    expect(within(toolbar).getByTestId("viewer-tool-row")).toBeTruthy();
    expect(railBox.childElementCount).toBe(0);
  });
});

it("stands the rows in a column with flat rules in the rail (phone-rail.css)", () => {
  const css = readFileSync(join(__dirname, "phone-rail.css"), "utf8");
  expect(css).toMatch(/\.viewer-tool-row-scroller--rail \.flex \{\s*flex-direction: column;/);
  // Survey's rules: 26px under Pan and Select, 20px above the open group.
  expect(css).toMatch(/\.viewer-tool-row-scroller--rail \.chrome-divider \{\s*width: 26px;\s*height: 1px;\s*margin: 3px 0;/);
  expect(css).toMatch(/\.viewer-tool-row-scroller--rail \.flex:not\(\.viewer-tool-groups\) > \.chrome-divider \{\s*width: 20px;/);
  // Survey's 28px chip on a 33px pitch.
  expect(css).toMatch(/\.viewer-tool-row-scroller--rail \.flex \{\s*flex-direction: column;\s*gap: 5px;/);
  expect(css).toMatch(/\.viewer-tool-row-scroller--rail button \{[^}]*width: 28px;[^}]*height: 28px;/);
});

describe("revealRailTools", () => {
  function box(top: number, height: number) {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => new DOMRect(0, top, 44, height);
    return el;
  }

  function scroller() {
    const column = box(0, 300);
    Object.defineProperty(column, "scrollHeight", { value: 900 });
    Object.defineProperty(column, "clientHeight", { value: 300 });
    column.scrollTo = ((to: ScrollToOptions) => { column.scrollTop = to.top ?? 0; }) as typeof column.scrollTo;
    return column;
  }

  it("scrolls the column down until the whole group shows", () => {
    const column = scroller();
    revealRailTools(column, box(250, 200), box(253, 28));
    expect(column.scrollTop).toBe(158);
  });

  it("keeps the icon over a group too tall to show whole", () => {
    const column = scroller();
    revealRailTools(column, box(250, 500), box(253, 28));
    expect(column.scrollTop).toBe(210);
  });

  it("shows the picked tool when it is far down a tall group", () => {
    const column = scroller();
    revealRailTools(column, box(250, 500), box(700, 28));
    expect(column.scrollTop).toBe(428);
  });

  it("leaves a column that fits alone", () => {
    const column = box(0, 300);
    Object.defineProperty(column, "scrollHeight", { value: 300 });
    Object.defineProperty(column, "clientHeight", { value: 300 });
    column.scrollTop = 0;
    revealRailTools(column, box(250, 200), box(380, 44));
    expect(column.scrollTop).toBe(0);
  });
});
