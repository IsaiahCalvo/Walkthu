// @vitest-environment jsdom
//
// 03.5-01 NEW component test for D-24:
// "× on sidebar header dispatches SIDEBAR_CLOSED + POPUP_OPENED in order"
//
// Per RESEARCH §G.6 the contract is "× on the rendered sidebar header
// dispatches both actions in order" — a manual-dispatch unit test of the
// onClick handler in isolation tests the wrong contract; this MUST render
// the real <PinSidebar /> via React Testing Library.
//
// We mock TipTapEditor and the carousels so the test exercises only the
// header — the editor + carousels are out of scope for D-24.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";
import { updateNodeAction, upsertNodeNotesAction } from "@/app/actions/node-actions";
import { ViewerModeProvider } from "../viewer-mode";
import { draftKey } from "./pin-draft-persistence";
import type { TipTapEditorProps } from "./tiptap-editor";
import type { NotesEditorProps } from "../../notes/notes-editor";

// --- Mocks (registered before importing the component under test) ----------
// TipTap pulls in ProseMirror DOM ops that are expensive to set up in jsdom
// and not relevant to the D-24 contract. Replace with a plain stub.
vi.mock("./deferred-tiptap-editor", () => ({
  DeferredTipTapEditor: ({ onChange }: TipTapEditorProps) => <button type="button" onClick={() => onChange("Sidebar note")}>Edit note</button>,
}));
vi.mock("../../notes/notes-editor", () => ({
  NotesEditor: ({ onChange, saveState, documentId }: NotesEditorProps) => <div>
    <output data-testid="sidebar-save-state">{saveState}</output>
    <output data-testid="sidebar-document-id">{documentId}</output>
    <button type="button" onClick={() => onChange("Sidebar note")}>Edit note</button>
  </div>,
}));
vi.mock("./media-carousel", () => ({
  MediaCarousel: () => null,
}));
vi.mock("./audio-carousel", () => ({
  AudioCarousel: () => null,
}));
// Server actions get called from inside the component; stub them.
vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(async () => ({ ok: true })),
  upsertNodeNotesAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(async () => ({
    ok: true,
    signedReadUrl: "/signed-media",
  })),
}));
vi.mock("@/lib/pin-media", () => ({
  uploadPinMedia: vi.fn(async () => ({ ok: true })),
}));

import { PinSidebar } from "./pin-sidebar";
import type { NodeRecord } from "@/lib/walkthroughs";

const mockNode: NodeRecord = {
  id: "node-abc",
  floor_id: "floor-1",
  title: "Test node",
  pageIndex: 0,
  xPct: 0.5,
  yPct: 0.5,
  updated_at: "2026-04-29T00:00:00Z",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

const updateNodeMock = vi.mocked(updateNodeAction);
const upsertNotesMock = vi.mocked(upsertNodeNotesAction);
const sidebarProps = { walkthroughId: "w1", open: true, node: mockNode, notes: null, nodeMedia: [], nodeAudio: [], dispatch: vi.fn() };

describe("PinSidebar — D-24: × dispatches SIDEBAR_CLOSED + POPUP_OPENED in order", () => {
  beforeEach(() => {
    window.localStorage.clear();
    updateNodeMock.mockReset().mockResolvedValue({ ok: true, updatedAt: "2026-10-10T12:00:00Z" });
    upsertNotesMock.mockReset().mockResolvedValue({ ok: true, updatedAt: "2026-10-10T12:00:00Z" });
    // Standalone tests supply the viewer portal used by the sidebar.
    if (!document.getElementById("viewer-pin-sidebar-root")) {
      const root = document.createElement("div");
      root.id = "viewer-pin-sidebar-root";
      document.body.appendChild(root);
    }
  });

  afterEach(async () => {
    await act(async () => { cleanup(); });
    vi.useRealTimers();
    window.localStorage.clear();
    document.documentElement.style.removeProperty("--notes-rail-width");
  });

  it("reserves both sidebar and workspace widths without replacing the workspace width", async () => {
    document.documentElement.style.setProperty("--notes-rail-width", "48px");
    const { rerender } = render(<PinSidebar {...sidebarProps} />);
    const sidebar = await screen.findByTestId("pin-sidebar");
    expect(sidebar.classList.contains("right-[var(--notes-rail-width,0px)]")).toBe(true);
    expect(sidebar.style.maxWidth).toBe("max(0px, calc(100% - var(--notes-rail-width, 0px)))");
    expect(document.getElementById("viewer-pin-sidebar-root")!.style.getPropertyValue("--pin-sidebar-width")).toBe("calc(min(380px, max(0px, calc(100% - var(--notes-rail-width, 0px)))) + var(--notes-rail-width, 0px))");
    document.documentElement.style.setProperty("--notes-rail-width", "min(340px, calc(100vw - 16px))");
    expect(document.getElementById("viewer-pin-sidebar-root")!.style.getPropertyValue("--pin-sidebar-width")).toBe("calc(min(380px, max(0px, calc(100% - var(--notes-rail-width, 0px)))) + var(--notes-rail-width, 0px))");

    rerender(<PinSidebar {...sidebarProps} open={false} />);
    expect(document.getElementById("viewer-pin-sidebar-root")!.style.getPropertyValue("--pin-sidebar-width")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--notes-rail-width")).toBe("min(340px, calc(100vw - 16px))");
  });

  it("keeps one viewer's pin reservation when another retained sidebar is closed", async () => {
    const one=document.createElement("div"), two=document.createElement("div");
    one.dataset.testid=two.dataset.testid="walkthrough-viewer";
    one.style.setProperty("--notes-rail-width","308px");two.style.setProperty("--notes-rail-width","48px");
    const a=document.createElement("div"), b=document.createElement("div");a.id="pin-rail-one";b.id="pin-rail-two";
    one.append(a);two.append(b);document.body.append(one,two);
    document.documentElement.style.setProperty("--pin-sidebar-width","11px");
    try {
      const view=render(<><PinSidebar key="one" {...sidebarProps} portalRootId="pin-rail-one"/><PinSidebar key="two" {...sidebarProps} walkthroughId="w2" portalRootId="pin-rail-two" open={false}/></>);
      await waitFor(()=>expect(one.style.getPropertyValue("--pin-sidebar-width")).not.toBe(""));
      expect(two.style.getPropertyValue("--pin-sidebar-width")).toBe("");
      expect(document.documentElement.style.getPropertyValue("--pin-sidebar-width")).toBe("11px");
      expect(one.style.getPropertyValue("--notes-rail-width")).toBe("308px");
      view.rerender(<><PinSidebar key="one" {...sidebarProps} portalRootId="pin-rail-one"/></>);
      expect(one.style.getPropertyValue("--pin-sidebar-width")).not.toBe("");
      view.unmount();expect(one.style.getPropertyValue("--pin-sidebar-width")).toBe("");
    } finally {one.remove();two.remove();document.documentElement.style.removeProperty("--pin-sidebar-width");}
  });

  it("restores a saved recovery title without discarding it on a failed save", async () => {
    const key = draftKey.node("w1", mockNode.id, "title");
    window.localStorage.setItem(key, "Recovered title");
    updateNodeMock.mockResolvedValueOnce({ ok: false, reason: "Not authorized" });
    render(<PinSidebar {...sidebarProps} />);
    const input = await screen.findByLabelText("Pin title");
    expect((input as HTMLInputElement).value).toBe("Recovered title");
    await act(async () => { fireEvent.blur(input); });
    expect((input as HTMLInputElement).value).toBe("Recovered title");
    expect(window.localStorage.getItem(key)).toBe("Recovered title");
    await act(async () => { fireEvent.blur(input); });
    expect(window.localStorage.getItem(key)).toBeNull();
  });

  it("serializes title saves and keeps a newer title draft when an older request succeeds", async () => {
    const first = deferred<{ ok: true; updatedAt: string }>();
    const latest = deferred<{ ok: true; updatedAt: string }>();
    updateNodeMock.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => latest.promise);
    const key = draftKey.node("w1", mockNode.id, "title");
    render(<PinSidebar {...sidebarProps} />);
    const input = await screen.findByLabelText("Pin title");
    await act(async () => {
      fireEvent.change(input, { target: { value: "First title" } });
      fireEvent.blur(input);
    });
    await act(async () => {
      fireEvent.change(input, { target: { value: "Latest title" } });
      fireEvent.blur(input);
    });
    expect(updateNodeMock).toHaveBeenCalledOnce();
    await act(async () => { first.resolve({ ok: true, updatedAt: "first" }); });
    expect(updateNodeMock).toHaveBeenLastCalledWith({ nodeId: mockNode.id, title: "Latest title" });
    expect((input as HTMLInputElement).value).toBe("Latest title");
    expect(window.localStorage.getItem(key)).toBe("Latest title");
    await act(async () => { latest.resolve({ ok: true, updatedAt: "latest" }); });
    expect(window.localStorage.getItem(key)).toBeNull();
  });

  it("flushes notes immediately when the sidebar closes", async () => {
    render(<PinSidebar {...sidebarProps} />);
    const edit = await screen.findByRole("button", { name: "Edit note" });
    vi.useFakeTimers();
    fireEvent.click(edit);
    expect(window.localStorage.getItem(draftKey.node("w1", mockNode.id, "notes"))).toBe("Sidebar note");
    expect(upsertNotesMock).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByLabelText("Close sidebar")); });
    expect(upsertNotesMock).toHaveBeenCalledExactlyOnceWith({ nodeId: mockNode.id, text: "Sidebar note" });
  });

  it("saves a title reverted to its original value after an earlier save finishes", async () => {
    const first = deferred<{ ok: true; updatedAt: string }>();
    updateNodeMock.mockImplementationOnce(() => first.promise);
    render(<PinSidebar {...sidebarProps} />);
    const input = await screen.findByLabelText("Pin title");
    await act(async () => {
      fireEvent.change(input, { target: { value: "Temporary title" } });
      fireEvent.blur(input);
    });
    await act(async () => {
      fireEvent.change(input, { target: { value: mockNode.title } });
      fireEvent.blur(input);
    });
    const key = draftKey.node("w1", mockNode.id, "title");
    expect(window.localStorage.getItem(key)).toBe(mockNode.title);
    expect(updateNodeMock).toHaveBeenCalledOnce();
    await act(async () => { first.resolve({ ok: true, updatedAt: "first" }); });
    expect(updateNodeMock).toHaveBeenNthCalledWith(2, { nodeId: mockNode.id, title: mockNode.title });
    expect((input as HTMLInputElement).value).toBe(mockNode.title);
    expect(window.localStorage.getItem(key)).toBeNull();
  });

  it("ignores private title drafts and blocks edits in readonly mode", async () => {
    const titleKey = draftKey.node("w1", mockNode.id, "title");
    const notesKey = draftKey.node("w1", mockNode.id, "notes");
    window.localStorage.setItem(titleKey, "Private title");
    window.localStorage.setItem(notesKey, "Private note");
    const dispatch = vi.fn();
    render(<ViewerModeProvider value={{ mode: "readonly" }}><PinSidebar {...sidebarProps} dispatch={dispatch} /></ViewerModeProvider>);
    const input = await screen.findByLabelText("Pin title");
    const edit = await screen.findByRole("button", { name: "Edit note" });
    expect((input as HTMLInputElement).value).toBe(mockNode.title);
    await act(async () => {
      fireEvent.change(input, { target: { value: "Unauthorized title" } });
      fireEvent.blur(input);
      fireEvent.click(edit);
    });
    expect(updateNodeMock).not.toHaveBeenCalled();
    expect(upsertNotesMock).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(titleKey)).toBe("Private title");
    expect(window.localStorage.getItem(notesKey)).toBe("Private note");
  });

  it("clicks the × close button → dispatches SIDEBAR_CLOSED then POPUP_OPENED", async () => {
    const dispatchSpy = vi.fn();

    render(
      <PinSidebar
        walkthroughId="w1"
        open={true}
        node={mockNode}
        notes={null}
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={dispatchSpy}
      />,
    );

    const closeBtn = await screen.findByLabelText("Close sidebar");
    fireEvent.click(closeBtn);

    // D-24 contract: dispatch pair in order — SIDEBAR_CLOSED first, then
    // POPUP_OPENED for the same node so the user lands on the compact popup.
    expect(dispatchSpy).toHaveBeenCalledTimes(2);
    expect(dispatchSpy).toHaveBeenNthCalledWith(1, { type: "SIDEBAR_CLOSED" });
    expect(dispatchSpy).toHaveBeenNthCalledWith(2, {
      type: "POPUP_OPENED",
      pinId: mockNode.id,
    });
  });
});
