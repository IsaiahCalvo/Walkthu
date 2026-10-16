// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { DEMO_PAGES, demoLinks } from "@/components/dev/indoor-page-links/fixtures";
import { ViewerModeProvider } from "../viewer-mode";
import { PageLinkFocusView } from "./page-link-focus-view";
import { ViewerToolbar } from "../viewer-toolbar";
import { PageLinkToolButton } from "./link-icon";
import type { LinkPage } from "@/lib/indoor-page-links";

const renderPreview = (page: LinkPage) => <span>{page.title}</span>;
const getPageSize = () => ({ width: 720, height: 480 });
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function Harness({ pages = DEMO_PAGES, initialPage = 0 }: { pages?: LinkPage[]; initialPage?: number }) {
  const [currentKey, onNavigate] = useState(pages[initialPage].key);
  const [links, onLinksChange] = useState(demoLinks);
  return <PageLinkFocusView pages={pages} links={links} currentKey={currentKey}
    onNavigate={onNavigate} onLinksChange={onLinksChange} onExit={vi.fn()}
    getPageSize={getPageSize} renderPreview={renderPreview} />;
}
function choose(side: string, page: number) {
  fireEvent.click(screen.getByRole("button", { name: `Connect page ${side}` }));
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Page ${page},`) }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}
describe("controlled viewer page-link focus", () => {
  it("keeps indirect cross-level links visible and names the conflict through an unassigned sheet", () => {
    const pages = DEMO_PAGES.map((page, i) => i === 1 ? { ...page, physicalFloorId: null, physicalFloorLabel: null } : i === 3 ? { ...page, physicalFloorId: "upper", physicalFloorLabel: "Upper" } : page);
    render(<Harness pages={pages} />);
    expect(screen.getByRole("status").textContent).toContain("Linked pages have conflicting physical levels");
    fireEvent.click(screen.getByRole("button", { name: "Manage right connection to Page 2" }));
    expect(screen.getByText("Level conflict — review this connection group")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Page 2" })).toBeTruthy();
  });

  it("connects reciprocally and browses without emitting a position fix", () => {
    render(<Harness />); choose("bottom", 3);
    fireEvent.click(screen.getByRole("button", { name: "Connect pages" }));
    fireEvent.click(screen.getByRole("button", { name: "Manage bottom connection to Page 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Open Page 3" }));
    expect(screen.getByRole("button", { name: "Manage top connection to Page 1" })).toBeTruthy();
  });
  it("names displaced connections, cancels safely and requires a second replacement action", () => {
    render(<Harness />);
    const original = screen.getByRole("button", { name: "Manage right connection to Page 2" });
    fireEvent.click(original);
    fireEvent.click(screen.getByRole("button", { name: "Choose a different page" }));
    fireEvent.click(screen.getByRole("button", { name: /^Page 3,/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review replacement" }));
    expect(screen.getByText("Page 1 right → Page 2 will be unlinked in both directions.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Replace and connect" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Manage right connection to Page 2" })).toBeTruthy();
    fireEvent.click(original); fireEvent.click(screen.getByRole("button", { name: "Choose a different page" }));
    fireEvent.click(screen.getByRole("button", { name: /^Page 3,/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review replacement" }));
    fireEvent.click(screen.getByRole("button", { name: "Replace and connect" }));
    expect(screen.queryByRole("button", { name: "Manage right connection to Page 2" })).toBeNull();
    expect(screen.getByRole("button", { name: "Manage right connection to Page 3" })).toBeTruthy();
  });
  it("shows directional existing links, blocks different floors and preserves pending floors", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Connect page bottom" }));
    expect(screen.getByText(/Bottom → Page 4 · Left → Page 1/)).toBeTruthy();
    expect((screen.getByRole("button", { name: /^Page 5,/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Annex" } });
    fireEvent.click(screen.getByRole("button", { name: /^Page 6,/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Add pending connection" }));
    expect(screen.getByRole("status").textContent).toContain("floor confirmation pending");
  });
  it("describes existing connections, occupied edges and pending floors to assistive technology", () => {
    render(<Harness initialPage={2} />);
    fireEvent.click(screen.getByRole("button", { name: "Connect page right" }));
    const occupied = screen.getByRole("button", { name: /^Page 2,/,
      description: "Bottom → Page 4 · Left → Page 1 Left edge occupied" }) as HTMLButtonElement;
    expect(occupied.disabled).toBe(false);
    expect(screen.getByRole("button", { name: /^Page 6,/,
      description: "No links Left edge free Floor unassigned" })).toBeTruthy();
    const differentFloor = screen.getByRole("button", { name: /^Page 5,/,
      description: "No links Different floor" }) as HTMLButtonElement;
    expect(differentFloor.disabled).toBe(true);
  });
  it("keeps description targets unique across pickers and stable through filtering", () => {
    render(<><Harness initialPage={2} /><Harness initialPage={2} /></>);
    const roots = screen.getAllByRole("region", { name: "Link pages around Page 3" });
    for (const root of roots) fireEvent.click(within(root).getByRole("button", { name: "Connect page right" }));
    const first = within(roots[0]).getByRole("button", { name: /^Page 2,/ });
    const second = within(roots[1]).getByRole("button", { name: /^Page 2,/ });
    const targets = (button: HTMLElement) => button.getAttribute("aria-describedby")!.split(/\s+/);
    const before = targets(first);
    expect(new Set([...before, ...targets(second)]).size).toBe(before.length + targets(second).length);
    for (const root of roots) for (const button of within(root).getAllByRole("button", { name: /^Page \d+,/ })) {
      for (const target of targets(button)) {
        expect(document.querySelectorAll(`[id="${target}"]`).length).toBe(1);
        expect(button.contains(document.getElementById(target))).toBe(true);
      }
    }
    const search = within(roots[0]).getByRole("searchbox");
    fireEvent.change(search, { target: { value: "Annex" } });
    fireEvent.change(search, { target: { value: "" } });
    expect(targets(within(roots[0]).getByRole("button", { name: /^Page 2,/ }))).toEqual(before);
  });
  it("invalidates revision-bound links and resets a staged candidate after asset replacement", () => {
    const { rerender } = render(<Harness />);
    choose("bottom", 3);
    const revised = DEMO_PAGES.map(p => p.key === DEMO_PAGES[1].key || p.key === DEMO_PAGES[2].key ? { ...p, assetId: `${p.assetId}-new` } : p);
    rerender(<Harness pages={revised} />);
    expect(screen.queryByRole("button", { name: "Connect pages" })).toBeNull();
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("older plan revision");
    expect(screen.queryByRole("button", { name: "Manage right connection to Page 2" })).toBeNull();
  });
  it("Escape closes picker and returns focus to the opening edge", () => {
    render(<Harness />); const edge = screen.getByRole("button", { name: "Connect page bottom" });
    fireEvent.click(edge); fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull(); expect(document.activeElement).toBe(edge);
  });
  it("unlink requires explicit review and removes the reciprocal relationship", () => {
    render(<Harness />); fireEvent.click(screen.getByRole("button", { name: "Manage right connection to Page 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Unlink connection" }));
    fireEvent.click(screen.getByRole("button", { name: "Unlink both pages" }));
    expect(screen.getByRole("button", { name: "Connect page right" })).toBeTruthy();
  });
  it("places optional Link immediately after Pin, preserving readonly tools", () => {
    const { rerender } = render(<ViewerToolbar activeTool="pan" onToolChange={vi.fn()}
      afterPin={<PageLinkToolButton active={false} onClick={vi.fn()} />} />);
    const toolbar = screen.getByTestId("viewer-toolbar");
    const buttons = within(toolbar).getAllByRole("button");
    const pin = buttons.findIndex(b => b.getAttribute("aria-label") === "Pin current tool");
    expect(buttons[pin + 1].getAttribute("aria-label")).toBe("Link pages");
    rerender(<ViewerModeProvider value={{ mode: "readonly" }}><ViewerToolbar activeTool="pan" onToolChange={vi.fn()}
      afterPin={<PageLinkToolButton active={false} onClick={vi.fn()} />} /></ViewerModeProvider>);
    expect(screen.queryByRole("button", { name: "Link pages" })).toBeNull();
  });
  it("does not expose linking mutations when a leaf is mounted in readonly", () => {
    render(<ViewerModeProvider value={{ mode: "readonly" }}><Harness /></ViewerModeProvider>);
    expect(screen.queryByRole("button", { name: /Connect page/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("unavailable");
  });
  it("keeps its measured root across readonly-to-edit transitions", () => {
    const { rerender } = render(<ViewerModeProvider value={{ mode: "readonly" }}><Harness /></ViewerModeProvider>);
    rerender(<ViewerModeProvider value={{ mode: "edit" }}><Harness /></ViewerModeProvider>);
    const edge = screen.getByRole("button", { name: "Connect page bottom" });
    expect(edge.style.width).toBe("44px");
    fireEvent.click(edge);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("measures available pages after mounting with a missing page", () => {
    const props = { currentKey: DEMO_PAGES[0].key, links: [], onNavigate: vi.fn(),
      onLinksChange: vi.fn(), onExit: vi.fn(), getPageSize, renderPreview };
    const { rerender } = render(<PageLinkFocusView {...props} pages={[]} />);
    expect(screen.getByRole("status").textContent).toContain("no longer available");
    rerender(<PageLinkFocusView {...props} pages={DEMO_PAGES} />);
    expect(screen.getByRole("button", { name: "Connect page bottom" }).style.width).toBe("44px");
  });
});
