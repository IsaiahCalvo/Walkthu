// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTabState, STORAGE_KEY, type TabId } from "./tab-state";
import { TabStrip } from "./tab-strip";
import { requestWalkthroughPdfExport } from "@/lib/pdf-export-requests";
import { renameWalkthroughAction } from "@/app/actions/walkthrough-management-actions";
import { resetTooltipTiming } from "../viewer/survey/tabs/Tooltip";
vi.mock("@/lib/pdf-export-requests", () => ({ requestWalkthroughPdfExport: vi.fn() }));
vi.mock("./avatar-menu", () => ({ AvatarMenu: () => <span /> }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ renameWalkthroughAction: vi.fn() }));
beforeEach(() => { resetTooltipTiming(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); window.localStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks(); });
const tabs: TabId[] = [{kind:"home"}, {kind:"walkthrough",walkthroughId:"a",name:"First drawing.pdf"}, {kind:"walkthrough",walkthroughId:"b",name:"Second drawing.pdf"}, {kind:"walkthrough",walkthroughId:"c",name:"Third drawing.pdf"}];
describe("Survey tab host adapters", () => {
  it("keeps Home first, keeps the active document, and saves a valid reordered set", () => {
    const {result} = renderHook(useTabState);
    act(() => result.current.applyHydratedTabs(tabs, "b"));
    act(() => result.current.reorderTabs(["c","b","a"]));
    expect(result.current.tabs).toEqual([tabs[0],tabs[3],tabs[2],tabs[1]]);
    expect(result.current.tabs[result.current.activeIndex]).toEqual(tabs[2]);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toEqual(result.current.tabs);
    act(() => result.current.reorderTabs(["c","c","a"]));
    expect(result.current.tabs).toEqual([tabs[0],tabs[3],tabs[2],tabs[1]]);
  });
  it("selects the next document when the active tab closes, and keeps Home pinned", () => {
    const {result} = renderHook(useTabState);
    act(() => result.current.applyHydratedTabs(tabs, "b"));
    act(() => result.current.closeTab(2));
    expect(result.current.tabs[result.current.activeIndex]).toEqual(tabs[3]);
    act(() => result.current.closeTab(0));
    expect(result.current.tabs[0]).toEqual({kind:"home"});
  });
  it("renames an inactive tab without changing the active document", () => {
    const {result} = renderHook(useTabState);
    act(() => result.current.applyHydratedTabs(tabs, "b"));
    act(() => result.current.renameTab("a", "New name"));
    expect(result.current.activeIndex).toBe(2);
    expect(result.current.tabs[1]).toMatchObject({name:"New name"});
  });
  it("offers keyboard tab menus and routes close others through the batch close adapter", () => {
    const closeTab = vi.fn();
    render(<TabStrip state={{tabs,activeIndex:2}} actions={{openWalkthrough:vi.fn(),closeTab,closeTabs:closeTab,setActive:vi.fn(),reorderTabs:vi.fn(),renameTab:vi.fn()}} user={{id:"u",email:null,displayName:null}} onActivateHome={vi.fn()} onActivateWalkthrough={vi.fn()}/>);
    fireEvent.keyDown(screen.getByRole("button",{name:"Second drawing.pdf"}),{key:"F10",shiftKey:true});
    expect(screen.getByRole("menu",{name:"Second drawing.pdf tab"})).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem",{name:"Close other tabs"}));
    expect(closeTab.mock.calls).toEqual([[["a","c"]]]);
  });
  it("closes on middle-click and shows the whole filename after Survey's hover delay", () => {
    vi.useFakeTimers();
    const closeTab = vi.fn();
    render(<TabStrip state={{tabs,activeIndex:2}} actions={{openWalkthrough:vi.fn(),closeTab,closeTabs:closeTab,setActive:vi.fn(),reorderTabs:vi.fn(),renameTab:vi.fn()}} user={{id:"u",email:null,displayName:null}} onActivateHome={vi.fn()} onActivateWalkthrough={vi.fn()}/>);
    fireEvent.mouseEnter(screen.getByText("First drawing.pdf"));
    expect(screen.getAllByText("First drawing.pdf")).toHaveLength(1);
    act(() => vi.advanceTimersByTime(400));
    expect(screen.getAllByText("First drawing.pdf")).toHaveLength(2);
    fireEvent(screen.getByRole("button",{name:"Second drawing.pdf"}),new MouseEvent("auxclick",{button:1,bubbles:true}));
    expect(closeTab).toHaveBeenCalledWith(2);
    expect(screen.getByRole("button",{name:"Home tab"})).toBeTruthy();
  });
  it("keeps a bulk close open when the user declines, and closes all through cleanup when accepted", () => {
    const closeTab = vi.fn();
    const confirm = vi.spyOn(window,"confirm").mockReturnValue(false);
    render(<TabStrip state={{tabs,activeIndex:2}} actions={{openWalkthrough:vi.fn(),closeTab,closeTabs:closeTab,setActive:vi.fn(),reorderTabs:vi.fn(),renameTab:vi.fn()}} user={{id:"u",email:null,displayName:null}} onActivateHome={vi.fn()} onActivateWalkthrough={vi.fn()}/>);
    fireEvent.contextMenu(screen.getByRole("button",{name:"Second drawing.pdf"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Close all tabs"}));
    expect(closeTab).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.contextMenu(screen.getByRole("button",{name:"Second drawing.pdf"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Close all tabs"}));
    expect(closeTab.mock.calls).toEqual([[["a","b","c"]]]);
  });
  it("retains the chosen tab and its active index when closing both earlier and later tabs", () => {
    const {result} = renderHook(useTabState);
    act(() => result.current.applyHydratedTabs(tabs, "a"));
    const activate = vi.fn();
    render(<TabStrip state={result.current} actions={result.current} user={{id:"u",email:null,displayName:null}} onActivateHome={vi.fn()} onActivateWalkthrough={activate}/>);
    fireEvent.contextMenu(screen.getByRole("button",{name:"Third drawing.pdf"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Close other tabs"}));
    expect(result.current.tabs).toEqual([tabs[0],tabs[3]]);
    expect(result.current.activeIndex).toBe(1);
    expect(activate).toHaveBeenCalledWith("c",1);
  });
  it("runs the existing queued PDF export for the chosen tab", () => {
    const activate = vi.fn();
    render(<TabStrip state={{tabs,activeIndex:2}} actions={{openWalkthrough:vi.fn(),closeTab:vi.fn(),closeTabs:vi.fn(),setActive:vi.fn(),reorderTabs:vi.fn(),renameTab:vi.fn()}} user={{id:"u",email:null,displayName:null}} onActivateHome={vi.fn()} onActivateWalkthrough={activate}/>);
    fireEvent.contextMenu(screen.getByRole("button",{name:"First drawing.pdf"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Download"}));
    expect(activate).toHaveBeenCalledWith("a",1);
    expect(requestWalkthroughPdfExport).toHaveBeenCalledWith("a");
  });
  it("leaves the name unchanged on a failed rename, then saves through the real server action", async () => {
    const renameTab = vi.fn();
    vi.mocked(renameWalkthroughAction).mockResolvedValueOnce({ok:false,reason:"Save failed"}).mockResolvedValueOnce({ok:true,updatedAt:"2026-10-24"});
    render(<TabStrip state={{tabs,activeIndex:2}} actions={{openWalkthrough:vi.fn(),closeTab:vi.fn(),closeTabs:vi.fn(),setActive:vi.fn(),reorderTabs:vi.fn(),renameTab}} user={{id:"u",email:null,displayName:null}} onActivateHome={vi.fn()} onActivateWalkthrough={vi.fn()}/>);
    fireEvent.contextMenu(screen.getByRole("button",{name:"First drawing.pdf"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Rename document"}));
    fireEvent.change(screen.getByRole("textbox",{name:"Name"}),{target:{value:"New drawing"}});
    fireEvent.click(screen.getByRole("button",{name:"Save"}));
    await screen.findByRole("alert");
    expect(renameTab).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Save"}));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(renameWalkthroughAction).toHaveBeenLastCalledWith({walkthroughId:"a",name:"New drawing"});
    expect(renameTab).toHaveBeenCalledWith("a","New drawing");
  });
  it("lists overflowing documents and activates the picked document", () => {
    vi.spyOn(HTMLElement.prototype,"scrollWidth","get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype,"clientWidth","get").mockReturnValue(200);
    const activate = vi.fn();
    render(<TabStrip state={{tabs,activeIndex:2}} actions={{openWalkthrough:vi.fn(),closeTab:vi.fn(),closeTabs:vi.fn(),setActive:vi.fn(),reorderTabs:vi.fn(),renameTab:vi.fn()}} user={{id:"u",email:null,displayName:null}} onActivateHome={vi.fn()} onActivateWalkthrough={activate}/>);
    fireEvent.click(screen.getByRole("button",{name:"All open documents (3)"}));
    const panel = screen.getByRole("dialog",{name:"Open documents"});
    expect(panel.querySelector('[aria-current="page"]')?.textContent).toContain("Second drawing.pdf");
    fireEvent.click(panel.querySelectorAll(".tab-strip-list__open")[2]);
    expect(activate).toHaveBeenCalledWith("c",3);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

});
