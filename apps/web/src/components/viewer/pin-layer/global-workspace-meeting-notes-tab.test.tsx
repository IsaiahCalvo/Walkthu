// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingDocumentJson } from "@walkthrough/shared";
import type { TranscriptInsightRecord } from "@/lib/walkthroughs";
import { ViewerModeProvider, type ViewerMode } from "../viewer-mode";
import type { TipTapEditorProps } from "./tiptap-editor";
import {
  GlobalWorkspaceMeetingNotesTab,
  type GlobalWorkspaceMeetingNotesTabProps,
} from "./global-workspace-meeting-notes-tab";

const updateMeetingNotesDocumentAction = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const editorProps = vi.hoisted(() => vi.fn<(props: TipTapEditorProps) => void>());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/app/actions/transcript-actions", () => ({
  updateMeetingNotesDocumentAction,
}));

vi.mock("./deferred-tiptap-editor", () => ({
  DeferredTipTapEditor: (props: TipTapEditorProps) => {
    editorProps(props);
    return (
      <textarea
        aria-label="Meeting notes draft"
        value={props.content ?? ""}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      />
    );
  },
}));

const insight: TranscriptInsightRecord = {
  id: "insight-1",
  recording_id: "recording-1",
  transcript_id: "transcript-1",
  provider: "offline",
  model: "local",
  summary: "Saved summary",
  talking_points: [],
  sections: [],
  next_steps: [],
  document_json: { type: "doc", content: [] },
  created_at: "2026-05-29T12:02:00Z",
};

function documentWithText(text: string): MeetingDocumentJson {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
}

function meetingNotesProps(
  overrides: Partial<GlobalWorkspaceMeetingNotesTabProps> = {},
): GlobalWorkspaceMeetingNotesTabProps {
  return {
    walkthroughId: "walkthrough-1",
    completedRecordingCount: 1,
    recordingIndex: 0,
    selectedInsight: insight,
    selectedActionItems: [],
    transcriptText: null,
    dispatch: vi.fn(),
    onRecordingIndexChange: vi.fn(),
    onMeetingNotesSaved: vi.fn(),
    ...overrides,
  };
}

function meetingNotes(mode: ViewerMode, props: GlobalWorkspaceMeetingNotesTabProps) {
  return (
    <ViewerModeProvider value={{ mode }}>
      <GlobalWorkspaceMeetingNotesTab {...props} />
    </ViewerModeProvider>
  );
}

describe("GlobalWorkspaceMeetingNotesTab readonly behavior", () => {
  const writeText = vi.fn();
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

  beforeEach(() => {
    vi.clearAllMocks();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
  });

  afterEach(() => {
    cleanup();
    if (originalClipboard) {
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("renders and copies the saved Summary without edit controls or writes", async () => {
    const props = meetingNotesProps();
    render(meetingNotes("readonly", props));

    expect(screen.getByText("Saved summary")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(editorProps).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copied" })).toBeVisible();
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Saved summary"));
    expect(updateMeetingNotesDocumentAction).not.toHaveBeenCalled();
    expect(props.onMeetingNotesSaved).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("preserves an owner draft through readonly and ignores a late editor change", () => {
    const props = meetingNotesProps();
    const ownerDraft = JSON.stringify(documentWithText("Unsaved owner draft"));
    const { rerender } = render(meetingNotes("edit", props));

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Meeting notes draft" }), {
      target: { value: ownerDraft },
    });
    const lateEditorChange = editorProps.mock.calls.at(-1)![0].onChange;

    rerender(meetingNotes("readonly", props));

    expect(screen.getByText("Saved summary")).toBeVisible();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeVisible();

    act(() => {
      lateEditorChange(JSON.stringify(documentWithText("Late readonly change")));
    });

    expect(updateMeetingNotesDocumentAction).not.toHaveBeenCalled();
    expect(props.onMeetingNotesSaved).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();

    rerender(meetingNotes("edit", props));

    expect(screen.getByRole("textbox", { name: "Meeting notes draft" })).toHaveValue(ownerDraft);
    expect(screen.getByRole("button", { name: "Save" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
  });

  it("still saves an owner draft after returning from readonly", async () => {
    const props = meetingNotesProps();
    const documentJson = documentWithText("Owner changes to save");
    updateMeetingNotesDocumentAction.mockResolvedValue({
      ok: true,
      documentJson,
      updatedAt: "2026-05-29T12:03:00Z",
    });
    const { rerender } = render(meetingNotes("edit", props));

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Meeting notes draft" }), {
      target: { value: JSON.stringify(documentJson) },
    });
    rerender(meetingNotes("readonly", props));
    rerender(meetingNotes("edit", props));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByText("Meeting notes saved.")).toBeVisible();
    });
    expect(props.onMeetingNotesSaved).toHaveBeenCalledWith(insight, documentJson);
    expect(updateMeetingNotesDocumentAction).toHaveBeenCalledExactlyOnceWith({
      walkthroughId: "walkthrough-1",
      insightId: insight.id,
      documentJson,
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
