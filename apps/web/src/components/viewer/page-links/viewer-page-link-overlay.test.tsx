// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IndoorTrackingEngine } from "@walkthrough/shared";
import { ViewerModeProvider } from "../viewer-mode";
import type { SheetEntry } from "../floor-rail-model";
import type { PhysicalLevelControls } from "../physical-levels/use-physical-levels";
import { ViewerPageLinkOverlay } from "./viewer-page-link-overlay";

vi.mock("./sheet-preview", () => ({ SheetPreview: ({ sheet }: { sheet: SheetEntry }) => <span>Preview {sheet.sheetNumber}</span> }));
const sheets: SheetEntry[] = [0, 1].map(pageIndex => ({ key: `document:${pageIndex}`, floorId: "document", pageIndex,
  sheetNumber: pageIndex+1, title: `Sheet ${pageIndex+1}`, nodeCount: 0, thumbnailHint: "PDF", assetFormat: "pdf", signedUrl: null }));
function setup() {
  const levels: PhysicalLevelControls = { levels: [], bindings: {}, writable: true, status: "loaded",
    createLevel: vi.fn(async () => null), bindSheet: vi.fn(async () => true), reload: vi.fn(), resetStale: vi.fn(async () => true) };
  const change = vi.fn(), exit = vi.fn(), navigate = vi.fn();
  return { levels, change, element: (key = "document:0") => <ViewerPageLinkOverlay sheets={sheets} assetIds={{document:"asset"}}
    currentKey={key} onNavigate={navigate} links={[]} onLinksChange={change} onExit={exit} physicalLevels={levels} /> };
}
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(900);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("actual page-link level controls and anchored picker ownership", () => {
  it("hides positioned level controls during the top picker without losing unsaved form state or emitting mutations", () => {
    const h = setup(), accept = vi.spyOn(IndoorTrackingEngine.prototype, "accept");render(h.element());
    fireEvent.click(screen.getByRole("button", {name:"New level"}));
    const input = screen.getByRole("textbox", {name:"New level name"}) as HTMLInputElement;
    fireEvent.change(input, {target:{value:"Unsaved ground floor"}});
    const wrapper = input.closest<HTMLElement>("[data-page-link-context-controls]")!;
    fireEvent.click(screen.getByRole("button", {name:"Connect page top"}));
    expect(screen.getByRole("dialog").closest("[data-placement]")).toHaveAttribute("data-placement", "anchored");
    expect(wrapper).toHaveAttribute("hidden");expect(wrapper).toHaveAttribute("inert");expect(wrapper).toHaveStyle({display:"none"});
    expect(input.isConnected).toBe(true);expect(screen.queryByRole("textbox", {name:"New level name"})).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", {name:"Find a page"}), {target:{value:"Sheet 2"}});
    fireEvent.click(screen.getByRole("button", {name:"Close page picker"}));
    expect(wrapper).not.toHaveAttribute("hidden");expect(wrapper).not.toHaveAttribute("inert");
    expect(screen.getByRole("textbox", {name:"New level name"})).toBe(input);expect(input.value).toBe("Unsaved ground floor");
    expect(h.levels.createLevel).not.toHaveBeenCalled();expect(h.levels.bindSheet).not.toHaveBeenCalled();
    expect(h.change).not.toHaveBeenCalled();expect(accept).not.toHaveBeenCalled();
  });
  it("restores the same controls on Escape without requiring a level assignment", () => {
    const h = setup();render(h.element());const select = screen.getByRole("combobox", {name:"Sheet level"});
    fireEvent.click(screen.getByRole("button", {name:"Connect page right"}));
    expect(screen.queryByRole("combobox", {name:"Sheet level"})).toBeNull();
    fireEvent.keyDown(screen.getByRole("searchbox"), {key:"Escape"});
    expect(screen.getByRole("combobox", {name:"Sheet level"})).toBe(select);
    expect(h.levels.bindSheet).not.toHaveBeenCalled();
  });
  it("renders no context controls for readonly or missing-page focus states", () => {
    const h = setup();const view = render(<ViewerModeProvider value={{mode:"readonly"}}>{h.element()}</ViewerModeProvider>);
    expect(screen.queryByRole("combobox", {name:"Sheet level"})).toBeNull();
    view.rerender(h.element("missing:0"));expect(screen.queryByRole("combobox", {name:"Sheet level"})).toBeNull();
    expect(h.levels.createLevel).not.toHaveBeenCalled();expect(h.levels.bindSheet).not.toHaveBeenCalled();
  });
});
