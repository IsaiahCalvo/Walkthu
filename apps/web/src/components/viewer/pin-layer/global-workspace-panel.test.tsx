// @vitest-environment jsdom

import { useEffect, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotesEditorProps } from "../../notes/notes-editor";
import { useViewerToolState } from "../use-viewer-tool-state";
import { GlobalWorkspacePanel } from "./global-workspace-panel";
import type { PinLayerAction } from "./pin-state";

const mocks = vi.hoisted(() => ({
  editorProps: vi.fn<(props: NotesEditorProps) => void>(),
  editorMounted: vi.fn(),
  editorUnmounted: vi.fn(),
  change: vi.fn(),
  retry: vi.fn(),
  flush: vi.fn(),
}));

vi.mock("../../notes/deferred-notes-editor", () => ({
  DeferredNotesEditor: function Editor(props: NotesEditorProps) {
    mocks.editorProps(props);
    const [text, setText] = useState(props.content ?? "");
    useEffect(() => {
      mocks.editorMounted();
      return () => { mocks.editorUnmounted(); };
    }, []);
    return <section data-testid="notes-editor" data-active={props.active}>
      <div data-testid="native-notes-canvas" data-notes-engine-host tabIndex={0} />
      <input aria-label="Notes text" value={text} onChange={(event) => {
        setText(event.currentTarget.value);
        props.onChange(event.currentTarget.value);
      }} />
    </section>;
  },
}));
vi.mock("../../notes/preload-notes-editor", () => ({preloadNotesEditor: vi.fn(async () => {})}));
vi.mock("./use-global-workspace-notes", () => ({
  useGlobalWorkspaceNotes: ({ walkthroughId }: { walkthroughId: string }) => ({
    content: "Saved notes",
    documentId: `drawer:${walkthroughId}`,
    saveState: "saved",
    saveError: null,
    handleNotesChange: mocks.change,
    retrySave: mocks.retry,
    flushSave: mocks.flush,
  }),
}));
vi.mock("./use-global-workspace-audio", () => ({
  useGlobalWorkspaceAudio: () => ({
    completedRecordings: [],
    audioTab: {},
  }),
}));
vi.mock("./global-workspace-media-tab", () => ({
  GlobalWorkspaceMediaTab: () => <div>Media content</div>,
}));
vi.mock("./global-workspace-audio-tab", () => ({
  GlobalWorkspaceAudioTab: () => <div>Audio content</div>,
}));
vi.mock("./global-workspace-meeting-notes-tab", () => ({
  GlobalWorkspaceMeetingNotesTab: () => <div>Summary content</div>,
}));

function PanelHarness({ initiallyOpen = true, walkthroughId = "walkthrough-1", portalRootId }: { initiallyOpen?: boolean; walkthroughId?: string; portalRootId?: string }) {
  const [open, setOpen] = useState(initiallyOpen);
  const { activeTool } = useViewerToolState({ initialTool: "pen", readonly: false, isActive: true });
  const dispatch = (action: PinLayerAction) => {
    if (action.type === "DRAWER_TOGGLED") setOpen(action.force ?? !open);
  };
  return <>
    <output data-testid="pdf-tool">{activeTool}</output>
    <GlobalWorkspacePanel
      walkthroughId={walkthroughId}
      portalRootId={portalRootId}
      open={open}
      notes={null}
      globalMedia={[]}
      dispatch={dispatch}
      audioRecordings={[]}
      latestCompletedRecording={null}
      hasActiveRecording={false}
      transcripts={[]}
      transcriptCues={[]}
      transcriptInsights={[]}
      actionItems={[]}
    />
  </>;
}

describe("GlobalWorkspacePanel Notes integration", () => {
  let portal: HTMLDivElement;
  beforeEach(() => {
    vi.clearAllMocks();
    portal = document.createElement("div");
    portal.id = "viewer-notes-rail-root";
    document.body.append(portal);
  });
  afterEach(() => {
    cleanup();
    portal.remove();
  });

  it("uses the same responsive width for the visible rail and its canvas reservation", async () => {
    render(<PanelHarness />);
    const rail = await screen.findByTestId("global-workspace-panel");
    expect(rail.style.width).toBe("308px");
    expect(rail.style.maxWidth).toBe("100%");
    expect(portal.style.getPropertyValue("--notes-rail-width")).toBe("308px");
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    await waitFor(() => expect(rail.style.width).toBe("48px"));
    expect(rail.style.maxWidth).toBe("100%");
    expect(portal.style.getPropertyValue("--notes-rail-width")).toBe("48px");
  });

  it("keeps each retained viewer's rail width through opening, resizing and unmounting another viewer", async () => {
    const one=document.createElement("div"), two=document.createElement("div");
    one.dataset.testid=two.dataset.testid="walkthrough-viewer";
    const a=document.createElement("div"), b=document.createElement("div");
    a.id="rail-one";b.id="rail-two";one.append(a);two.append(b);document.body.append(one,two);
    document.documentElement.style.setProperty("--notes-rail-width","48px");
    try {
      const view=render(<><PanelHarness key="one" walkthroughId="one" portalRootId="rail-one"/><PanelHarness key="two" walkthroughId="two" portalRootId="rail-two" initiallyOpen={false}/></>);
      await waitFor(()=>expect(one.style.getPropertyValue("--notes-rail-width")).toBe("308px"));
      expect(two.style.getPropertyValue("--notes-rail-width")).toBe("48px");
      window.dispatchEvent(new Event("resize"));
      expect(one.style.getPropertyValue("--notes-rail-width")).toBe("308px");
      expect(document.documentElement.style.getPropertyValue("--notes-rail-width")).toBe("48px");
      view.rerender(<PanelHarness key="one" walkthroughId="one" portalRootId="rail-one"/>);
      expect(one.style.getPropertyValue("--notes-rail-width")).toBe("308px");
      expect(two.style.getPropertyValue("--notes-rail-width")).toBe("");
      view.unmount();expect(one.style.getPropertyValue("--notes-rail-width")).toBe("");
    } finally {one.remove();two.remove();document.documentElement.style.removeProperty("--notes-rail-width");}
  });

  it("retains one Notes editor through tab switches and rail collapse", async () => {
    render(<PanelHarness />);
    const editor = await screen.findByTestId("notes-editor");
    await waitFor(() => expect(mocks.editorMounted).toHaveBeenCalledTimes(1));
    expect(editor.getAttribute("data-active")).toBe("true");
    fireEvent.change(screen.getByLabelText("Notes text"), { target: { value: "Draft on the same sheet" } });
    expect(mocks.change).toHaveBeenCalledWith("Draft on the same sheet");

    for (const tab of ["Media", "Audio", "Summary"]) {
      fireEvent.click(screen.getByRole("button", { name: tab }));
      expect(screen.getByText(`${tab} content`)).toBeTruthy();
      expect(screen.getByTestId("notes-editor")).toBe(editor);
      expect(editor.getAttribute("data-active")).toBe("false");
      expect(screen.getByTestId("global-workspace-notes").hidden).toBe(true);
    }

    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    expect(editor.getAttribute("data-active")).toBe("true");
    expect((screen.getByLabelText("Notes text") as HTMLInputElement).value).toBe("Draft on the same sheet");
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    await waitFor(() => expect(screen.getByTestId("global-workspace-body").hidden).toBe(true));
    expect(editor.getAttribute("data-active")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    expect(screen.getByTestId("notes-editor")).toBe(editor);
    expect(editor.getAttribute("data-active")).toBe("true");
    expect(mocks.editorMounted).toHaveBeenCalledTimes(1);
    expect(mocks.editorUnmounted).not.toHaveBeenCalled();

    expect(mocks.editorProps.mock.calls.at(-1)?.[0]).toMatchObject({
      documentId: "drawer:walkthrough-1",
      density: "full",
      content: "Saved notes",
      onChange: mocks.change,
      onRetrySave: mocks.retry,
      onFlushSave: mocks.flush,
    });
  });

  it("opens the requested collapsed tab and defers Notes until it is first visited", async () => {
    render(<PanelHarness initiallyOpen={false} />);
    await screen.findByRole("button", { name: "Notes" });
    expect(screen.queryByTestId("notes-editor")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Audio" }));
    expect(screen.getByText("Audio content")).toBeTruthy();
    expect(screen.queryByTestId("notes-editor")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Audio" }));
    expect(screen.queryByText("Audio content")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    await screen.findByTestId("notes-editor");
    expect(mocks.editorMounted).toHaveBeenCalledTimes(1);
  });

  it("keeps noneditable Notes canvas shortcuts from changing the PDF tool", async () => {
    render(<PanelHarness />);
    const canvas = await screen.findByTestId("native-notes-canvas");
    for (const event of [
      new KeyboardEvent("keydown", { key: "v", bubbles: true, cancelable: true }),
      new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }),
    ]) {
      canvas.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(screen.getByTestId("pdf-tool").textContent).toBe("pen");
    }
    fireEvent.keyDown(window, { key: "v" });
    await waitFor(() => expect(screen.getByTestId("pdf-tool").textContent).toBe("select"));
  });
});
