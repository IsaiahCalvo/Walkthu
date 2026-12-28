// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { Component, type ReactNode, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingDocumentJson } from "@walkthrough/shared";
import { updateMeetingNotesDocumentAction } from "@/app/actions/transcript-actions";
import { ServerActionError } from "@/lib/web-runtime/action-client";
import type { TranscriptInsightRecord } from "@/lib/walkthroughs";
import {
  TRANSCRIPT_INSIGHT_DETAIL_SELECT,
  buildTranscriptInsights,
} from "@/lib/walkthrough-read-model/details-transcripts";
import { GlobalWorkspaceMeetingNotesTab } from "./global-workspace-meeting-notes-tab";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("@/app/actions/transcript-actions", () => ({
  updateMeetingNotesDocumentAction: vi.fn(),
}));

// Lightweight TipTap stand-in so jsdom tests can edit and inspect the exact draft JSON.
vi.mock("./deferred-tiptap-editor", () => ({
  DeferredTipTapEditor: ({
    content,
    onChange,
  }: {
    content: string | null;
    onChange: (json: string) => void;
  }) => {
    const parsed = content ? (JSON.parse(content) as MeetingDocumentJson) : null;
    const paragraphs = (parsed?.content ?? [])
      .filter((node) => node.type === "paragraph")
      .map((node) =>
        ((node.content as Array<{ text?: string }> | undefined) ?? [])
          .map((child) => child.text ?? "")
          .join(""),
      );
    return (
      <textarea
        aria-label="Summary document editor"
        value={paragraphs.join("\n")}
        onChange={(event) => {
          const lines = event.target.value.split("\n");
          const nextDoc: MeetingDocumentJson = {
            type: "doc",
            content: [
              {
                type: "heading",
                attrs: { level: 2 },
                content: [{ type: "text", text: "Key Outcomes" }],
              },
              ...lines.map((line) => ({
                type: "paragraph",
                content: line ? [{ type: "text", text: line }] : [],
              })),
            ],
          };
          onChange(JSON.stringify(nextDoc));
        }}
      />
    );
  },
}));

const updateMeetingNotesMock = vi.mocked(updateMeetingNotesDocumentAction);

const BASE_DOC: MeetingDocumentJson = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Key Outcomes" }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Lobby camera verified." }],
    },
  ],
};

const EDITED_DOC: MeetingDocumentJson = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Key Outcomes" }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Lobby camera verified." }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Added offline line." }],
    },
  ],
};

const SECOND_EDITED_DOC: MeetingDocumentJson = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Key Outcomes" }],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Second online edit." }],
    },
  ],
};

const BASE_INSIGHT: TranscriptInsightRecord = {
  id: "insight-1",
  recording_id: "recording-1",
  transcript_id: "transcript-1",
  provider: "cloud",
  model: "gemini",
  summary: "Lobby camera verified.",
  talking_points: [],
  sections: [],
  next_steps: [],
  document_json: BASE_DOC,
  created_at: "2026-12-01T12:00:00.000Z",
  updated_at: "2026-12-01T12:00:00.000Z",
};

class ViewerErrorBoundary extends Component<
  { children: ReactNode },
  { crashed: boolean }
> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch() {}

  render() {
    if (this.state.crashed) {
      return <div>Couldn’t load walkthrough</div>;
    }
    return this.props.children;
  }
}

function SummaryEditHarness({
  insight = BASE_INSIGHT,
  onSaved = vi.fn(),
}: {
  insight?: TranscriptInsightRecord;
  onSaved?: (
    insight: TranscriptInsightRecord,
    documentJson: MeetingDocumentJson,
    updatedAt?: string,
  ) => void;
}) {
  const [selectedInsight, setSelectedInsight] =
    useState<TranscriptInsightRecord>(insight);

  return (
    <ViewerErrorBoundary>
      <GlobalWorkspaceMeetingNotesTab
        walkthroughId="walkthrough-1"
        completedRecordingCount={1}
        recordingIndex={0}
        startedAt="2026-12-01T12:00:00.000Z"
        selectedInsight={selectedInsight}
        selectedActionItems={[]}
        transcriptText="Lobby camera verified."
        dispatch={vi.fn()}
        onRecordingIndexChange={vi.fn()}
        onMeetingNotesSaved={(savedInsight, documentJson, updatedAt) => {
          onSaved(savedInsight, documentJson, updatedAt);
          setSelectedInsight((prev) => ({
            ...prev,
            document_json: documentJson,
            ...(updatedAt ? { updated_at: updatedAt } : {}),
          }));
        }}
      />
    </ViewerErrorBoundary>
  );
}

describe("summary (meeting notes) offline failure, retry, and conflict (#582)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps the editor open with the draft on offline Save and saves once on Retry", async () => {
    const onSaved = vi.fn();
    updateMeetingNotesMock
      .mockRejectedValueOnce(
        new ServerActionError("Action updateMeetingNotesDocumentAction network error.", {
          isTransportError: true,
        }),
      )
      .mockResolvedValueOnce({
        ok: true,
        documentJson: EDITED_DOC,
        updatedAt: "2026-12-01T12:02:00.000Z",
      });

    render(<SummaryEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const editor = screen.getByRole("textbox", {
      name: "Summary document editor",
    });
    fireEvent.change(editor, {
      target: { value: "Lobby camera verified.\nAdded offline line." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Couldn't save, check your connection/i);
    expect(
      screen.queryByText("Couldn’t load walkthrough"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Summary document editor" }),
    ).toHaveValue("Lobby camera verified.\nAdded offline line.");
    expect(onSaved).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(updateMeetingNotesMock).toHaveBeenCalledTimes(2);
    expect(updateMeetingNotesMock).toHaveBeenNthCalledWith(1, {
      walkthroughId: "walkthrough-1",
      insightId: "insight-1",
      documentJson: EDITED_DOC,
      expectedUpdatedAt: "2026-12-01T12:00:00.000Z",
    });
    expect(updateMeetingNotesMock).toHaveBeenNthCalledWith(2, {
      walkthroughId: "walkthrough-1",
      insightId: "insight-1",
      documentJson: EDITED_DOC,
      expectedUpdatedAt: "2026-12-01T12:00:00.000Z",
      isRetry: true,
    });
    expect(
      screen.queryByRole("textbox", { name: "Summary document editor" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Added offline line\./)).toBeInTheDocument();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);

    // Subsequent fresh edit uses the updated timestamp and omits isRetry.
    updateMeetingNotesMock.mockResolvedValueOnce({
      ok: true,
      documentJson: SECOND_EDITED_DOC,
      updatedAt: "2026-12-01T12:03:00.000Z",
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Summary document editor" }),
      { target: { value: "Second online edit." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(2);
    });
    expect(updateMeetingNotesMock).toHaveBeenNthCalledWith(3, {
      walkthroughId: "walkthrough-1",
      insightId: "insight-1",
      documentJson: SECOND_EDITED_DOC,
      expectedUpdatedAt: "2026-12-01T12:02:00.000Z",
    });
  });

  it("ignores duplicate Save and Retry clicks while a retry is in flight", async () => {
    const onSaved = vi.fn();
    let resolveRetry!: (value: {
      ok: true;
      documentJson: MeetingDocumentJson;
      updatedAt: string;
    }) => void;

    updateMeetingNotesMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRetry = resolve;
          }),
      );

    render(<SummaryEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Summary document editor" }),
      { target: { value: "Lobby camera verified.\nAdded offline line." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const retryButton = await screen.findByRole("button", { name: "Try again" });
    fireEvent.click(retryButton);
    fireEvent.click(retryButton);
    fireEvent.click(screen.getByRole("button", { name: /Sav/i }));

    expect(updateMeetingNotesMock).toHaveBeenCalledTimes(2);

    resolveRetry({
      ok: true,
      documentJson: EDITED_DOC,
      updatedAt: "2026-12-01T12:02:00.000Z",
    });

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(updateMeetingNotesMock).toHaveBeenCalledTimes(2);
  });

  it("confirms saved on lost-reply Retry without losing the draft", async () => {
    const onSaved = vi.fn();
    updateMeetingNotesMock
      // First save reached the server, but the reply was lost before reaching the browser.
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      // Retry reconciles the already-committed write on the server and returns ok: true.
      .mockResolvedValueOnce({
        ok: true,
        documentJson: EDITED_DOC,
        updatedAt: "2026-12-01T12:01:30.000Z",
      });

    render(<SummaryEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Summary document editor" }),
      { target: { value: "Lobby camera verified.\nAdded offline line." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const retryButton = await screen.findByRole("button", { name: "Try again" });
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith(
        BASE_INSIGHT,
        EDITED_DOC,
        "2026-12-01T12:01:30.000Z",
      );
    });
    expect(updateMeetingNotesMock).toHaveBeenNthCalledWith(2, {
      walkthroughId: "walkthrough-1",
      insightId: "insight-1",
      documentJson: EDITED_DOC,
      expectedUpdatedAt: "2026-12-01T12:00:00.000Z",
      isRetry: true,
    });
    expect(screen.getByText("Summary saved.")).toBeInTheDocument();
    expect(screen.getByText(/Added offline line\./)).toBeInTheDocument();
  });

  it("keeps the draft open and shows a conflict when another session edited Summary concurrently", async () => {
    const onSaved = vi.fn();
    updateMeetingNotesMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: false,
        conflict: true,
        reason: "Summary changed. Refresh and try again.",
      });

    render(<SummaryEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Summary document editor" }),
      { target: { value: "Lobby camera verified.\nAdded offline line." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Summary changed. Refresh and try again.");
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Summary document editor" }),
    ).toHaveValue("Lobby camera verified.\nAdded offline line.");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("discards the draft on Cancel and ignores a stale in-flight save", async () => {
    const onSaved = vi.fn();
    let resolveSave!: (value: {
      ok: true;
      documentJson: MeetingDocumentJson;
      updatedAt: string;
    }) => void;
    updateMeetingNotesMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );

    render(<SummaryEditHarness onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Summary document editor" }),
      { target: { value: "Lobby camera verified.\nDiscard me." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    resolveSave({
      ok: true,
      documentJson: EDITED_DOC,
      updatedAt: "2026-12-01T12:02:00.000Z",
    });

    await waitFor(() => {
      expect(
        screen.queryByRole("textbox", { name: "Summary document editor" }),
      ).not.toBeInTheDocument();
    });
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.queryByText("Discard me.")).not.toBeInTheDocument();
  });

  it("selects and maps updated_at on transcript insights for concurrency checks", () => {
    expect(TRANSCRIPT_INSIGHT_DETAIL_SELECT.split(",")).toContain("updated_at");
    const [mapped] = buildTranscriptInsights([
      {
        id: "insight-1",
        recording_id: "recording-1",
        transcript_id: "transcript-1",
        provider: "cloud",
        model: "gemini",
        summary: "Lobby camera verified.",
        talking_points: [],
        sections: [],
        next_steps: [],
        document_json: BASE_DOC,
        created_at: "2026-12-01T12:00:00.000Z",
        updated_at: "2026-12-01T12:05:00.000Z",
      },
    ]);
    expect(mapped?.updated_at).toBe("2026-12-01T12:05:00.000Z");
  });
});
