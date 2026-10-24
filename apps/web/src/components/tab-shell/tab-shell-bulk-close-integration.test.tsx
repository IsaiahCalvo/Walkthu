// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { TabShell } from "./tab-shell";
import { STORAGE_KEY } from "./tab-state";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({push: vi.fn(), prefetch: vi.fn()}),
}));
vi.mock("./avatar-menu", () => ({AvatarMenu: () => null}));
vi.mock("./use-home-stat-deltas", () => ({useHomeStatDeltas: () => undefined}));
vi.mock("./use-disable-native-zoom", () => ({useDisableNativeZoom: () => undefined}));
vi.mock("./use-tab-shell-preferences", () => ({
  useTabShellPreferences: () => ({transcriptionMode:"auto",nodeToolbarVisibleCount:6}),
}));
vi.mock("./deferred-walkthrough-viewer", () => ({
  DeferredWalkthroughViewer: ({initialData}: {initialData: WalkthroughDetails}) => <div data-testid={`viewer-${initialData.id}`} />,
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console,"log").mockImplementation(() => {});
  vi.spyOn(console,"warn").mockImplementation(() => {});
  window.history.replaceState(null,"","/walkthroughs/b");
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([
    {kind:"home"},
    ...["a","b","c"].map((id) => ({kind:"walkthrough",walkthroughId:id,name:id.toUpperCase()})),
  ]));
  window.__walkthroughPayloadRegistry = new Map([...["a","b"].map((id) => [id,details(id)] as const)]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.__walkthroughPayloadRegistry = undefined;
});

const user = {id:"owner",email:null,displayName:null,accountPlan:"free" as const,billingPlanId:"free" as const,preferences:{} as never};

describe("bulk close with real tab state, route activation, and viewer registry", () => {
  it("closes all without routing to or warming a cold tab selected by an intermediate fallback", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({details:details("c")})));
    vi.stubGlobal("fetch",fetchMock);
    vi.spyOn(window,"confirm").mockReturnValue(true);
    render(<TabShell user={user}>Home route</TabShell>);
    await act(async () => {await Promise.resolve();});
    expect(screen.getByTestId("viewer-b")).toBeTruthy();
    expect(screen.queryByTestId("viewer-c")).toBeNull();
    const history = vi.spyOn(window.history,"pushState");

    fireEvent.contextMenu(screen.getByRole("button",{name:"B"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Close all tabs"}));
    await act(async () => {await vi.advanceTimersByTimeAsync(10_000);});

    expect(fetchMock).not.toHaveBeenCalled();
    expect(history.mock.calls.map((call) => call[2])).toEqual(["/"]);
    expect(window.location.pathname).toBe("/");
    expect(window.__walkthroughPayloadRegistry?.size).toBe(0);
    expect(screen.queryByTestId("viewer-c")).toBeNull();
    expect(screen.queryAllByTestId("tab-pill-walkthrough")).toHaveLength(0);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toEqual([{kind:"home"}]);
  });

  it("keeps one cold tab and warms only that final route when closing other tabs", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({details:details("c")})));
    vi.stubGlobal("fetch",fetchMock);
    render(<TabShell user={user}>Home route</TabShell>);
    await act(async () => {await Promise.resolve();});
    const history = vi.spyOn(window.history,"pushState");
    fireEvent.contextMenu(screen.getByRole("button",{name:"C"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Close other tabs"}));
    await act(async () => {await Promise.resolve(); await Promise.resolve();});

    expect(history.mock.calls.map((call) => call[2])).toEqual(["/walkthroughs/c"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/walkthroughs/c/details?level=initial");
    expect([...window.__walkthroughPayloadRegistry!.keys()]).toEqual(["c"]);
    expect(screen.getByTestId("viewer-c")).toBeTruthy();
    expect(screen.queryByTestId("viewer-a")).toBeNull();
    expect(screen.queryByTestId("viewer-b")).toBeNull();
    expect(screen.getByTestId("tab-pill-walkthrough").dataset.active).toBe("true");
  });
  it("disables Download for loaded empty or image-active documents while leaving cold tabs available", async () => {
    const mixed = details("a");
    mixed.floors = ["pdf", "jpeg"].map((format) => ({
      id:format,name:format,level_index:0,active_asset_id:`${format}-asset`,
      floor_assets:[{id:`${format}-asset`,kind:"floorplan",format,storage_path:`${format}.file`,original_filename:`${format}.file`,width:null,height:null}],
    }));
    window.__walkthroughPayloadRegistry!.set("a",mixed);
    window.sessionStorage.setItem("walkthrough.viewerSession.v1:a",JSON.stringify({activePageKey:"jpeg:0"}));
    render(<TabShell user={user}>Home route</TabShell>);
    await act(async () => {await Promise.resolve();});
    fireEvent.contextMenu(screen.getByRole("button",{name:"A"}));
    expect(screen.getByRole("menuitem",{name:"Download"}).hasAttribute("disabled")).toBe(true);
    fireEvent.contextMenu(screen.getByRole("button",{name:"B"}));
    expect(screen.getByRole("menuitem",{name:"Download"}).hasAttribute("disabled")).toBe(true);
    fireEvent.contextMenu(screen.getByRole("button",{name:"C"}));
    expect(screen.getByRole("menuitem",{name:"Download"}).hasAttribute("disabled")).toBe(false);
  });

});

function details(id: string): WalkthroughDetails {
  return {
    id,name:id.toUpperCase(),address:null,status:"ready",updated_at:"2026-10-24T00:00:00Z",owner_id:"owner",detailLevel:"full",nodeContentAudit:{},nodeContentAuditComplete:true,
    floors:[],shares:[],nodes:[],nodeTypes:[],templates:[],mediaAssets:[],notes:[],audioRecordings:[],transcripts:[],transcriptCues:[],transcriptInsights:[],actionItems:[],nodeMedia:{},nodeAudio:{},globalMedia:[],nodeNotes:{},walkthroughNotes:null,activeRecording:null,latestCompletedRecording:null,hasCleanedTranscript:false,audioRanges:[],annotationsByPage:{},
  };
}
