// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";

afterEach(() => {
  cleanup();
});

describe("HomeIndex", () => {
  it("renders and triggers the load-more control for paged documents", () => {
    const onLoadMoreWalkthroughs = vi.fn();

    render(
      <HomeIndex
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-05-29T12:00:00Z")}
        walkthroughs={[walkthrough()]}
        templates={[]}
        selectMode={false}
        selectedIds={new Set()}
        deleteError={null}
        onToggleSelect={vi.fn()}
        onOpenWalkthrough={vi.fn()}
        onEnterSelectMode={vi.fn()}
        onExitSelectMode={vi.fn()}
        onDeleteSelected={vi.fn()}
        onShareSelected={vi.fn()}
        hasMoreWalkthroughs
        isLoadingMoreWalkthroughs={false}
        loadMoreWalkthroughsError={null}
        onLoadMoreWalkthroughs={onLoadMoreWalkthroughs}
        onJumpToTemplates={vi.fn()}
        onUpload={vi.fn()}
        uploadDisabled={false}
        uploadError={null}
        onRetryUpload={vi.fn()}
      />,
    );

    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("1+ document");

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(onLoadMoreWalkthroughs).toHaveBeenCalledTimes(1);
  });

  it("disables load-more while the next page is loading", () => {
    render(
      <HomeIndex
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-05-29T12:00:00Z")}
        walkthroughs={[walkthrough()]}
        templates={[]}
        selectMode={false}
        selectedIds={new Set()}
        deleteError={null}
        onToggleSelect={vi.fn()}
        onOpenWalkthrough={vi.fn()}
        onEnterSelectMode={vi.fn()}
        onExitSelectMode={vi.fn()}
        onDeleteSelected={vi.fn()}
        onShareSelected={vi.fn()}
        hasMoreWalkthroughs
        isLoadingMoreWalkthroughs
        loadMoreWalkthroughsError={null}
        onLoadMoreWalkthroughs={vi.fn()}
        onJumpToTemplates={vi.fn()}
        onUpload={vi.fn()}
        uploadDisabled={false}
        uploadError={null}
        onRetryUpload={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: "Loading..." });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("hydrates deterministic dates before starting the client relative clock", async () => {
    const originalTimezone = process.env.TZ;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:01Z"));
    const props = {
      initialUpdatedAtReferenceTimeMs: Date.parse("2026-07-12T23:59:59Z"),
      walkthroughs: [
        walkthrough({ updated_at: "2026-06-04T00:30:00Z" }),
        walkthrough({
          id: "00000000-0000-4000-8000-000000000002",
          name: "Threshold document",
          updated_at: "2026-07-06T00:00:00Z",
        }),
      ],
      templates: [],
      selectMode: false,
      selectedIds: new Set<string>(),
      deleteError: null,
      onToggleSelect: vi.fn(),
      onOpenWalkthrough: vi.fn(),
      onEnterSelectMode: vi.fn(),
      onExitSelectMode: vi.fn(),
      onDeleteSelected: vi.fn(),
      onShareSelected: vi.fn(),
      hasMoreWalkthroughs: false,
      isLoadingMoreWalkthroughs: false,
      loadMoreWalkthroughsError: null,
      onLoadMoreWalkthroughs: vi.fn(),
      onJumpToTemplates: vi.fn(),
      onUpload: vi.fn(),
      uploadDisabled: false,
      uploadError: null,
      onRetryUpload: vi.fn(),
    };
    let root: Root | null = null;
    let container: HTMLDivElement | null = null;

    try {
      process.env.TZ = "UTC";
      const serverHtml = renderToString(<HomeIndex {...props} />);
      expect(serverHtml).toContain("6d ago");
      process.env.TZ = "America/New_York";
      const firstClientHtml = renderToString(<HomeIndex {...props} />);
      const hydrationContainer = document.createElement("div");
      container = hydrationContainer;
      hydrationContainer.innerHTML = serverHtml;
      document.body.append(hydrationContainer);
      const recoverableErrors: unknown[] = [];

      await act(async () => {
        root = hydrateRoot(hydrationContainer, <HomeIndex {...props} />, {
          onRecoverableError: (error) => recoverableErrors.push(error),
        });
      });

      expect(firstClientHtml).toBe(serverHtml);
      expect(recoverableErrors).toEqual([]);
      expect(hydrationContainer.textContent).toContain("Jun 4");
      expect(hydrationContainer.textContent).toContain("Jul 6");
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
      if (root) await act(async () => root?.unmount());
      container?.remove();
      vi.useRealTimers();
    }
  });

  it("uploads a plan picked with Upload or dropped on the list, as Survey's Upload does", () => {
    const onUpload = vi.fn();
    render(<HomeIndex {...baseProps()} onUpload={onUpload} />);
    const file = new File(["%PDF"], "Level 3.pdf", { type: "application/pdf" });

    fireEvent.change(screen.getByTestId("home-upload-input"), { target: { files: [file] } });
    expect(onUpload).toHaveBeenCalledWith(file);

    const list = screen.getByTestId("dropzone");
    fireEvent.dragOver(list, { dataTransfer: { types: ["Files"], files: [file] } });
    expect(list.getAttribute("data-state")).toBe("dragging-over");
    fireEvent.drop(list, { dataTransfer: { types: ["Files"], files: [file] } });
    expect(onUpload).toHaveBeenCalledTimes(2);
    expect(list.getAttribute("data-state")).toBe("idle");
  });

  it("takes no file while an upload is running", () => {
    const onUpload = vi.fn();
    render(<HomeIndex {...baseProps()} onUpload={onUpload} uploadDisabled />);
    expect((screen.getByTestId("home-upload-button") as HTMLButtonElement).disabled).toBe(true);
    const file = new File(["%PDF"], "Level 3.pdf", { type: "application/pdf" });
    fireEvent.drop(screen.getByTestId("dropzone"), { dataTransfer: { types: ["Files"], files: [file] } });
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("shows the first-walkthrough empty state in the list's card before any document", () => {
    const onJumpToTemplates = vi.fn();
    render(<HomeIndex {...baseProps()} walkthroughs={[]} onJumpToTemplates={onJumpToTemplates} />);
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("No documents yet");
    expect(screen.getByTestId("home-first-walkthrough")).toBeTruthy();
    expect(screen.queryByTestId("select-mode-toggle")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Set up a template" }));
    expect(onJumpToTemplates).toHaveBeenCalledTimes(1);
  });

  it("offers a way back when the search finds nothing and updates the heading count (#380)", () => {
    render(
      <HomeIndex
        {...baseProps()}
        walkthroughs={[
          walkthrough({ id: "w1", name: "Pass28 Walk A", status: "field-ready" }),
          walkthrough({ id: "w2", name: "Pass28 Walk B", status: "field-ready" }),
          walkthrough({ id: "w3", name: "Other Walk", status: "draft" }),
        ]}
      />,
    );
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 documents");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "Pass28" } });
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("2 of 3 documents");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "zzz" } });
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("0 of 3 documents");
    expect(screen.getByText("No documents match.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Show all documents" }));
    expect(screen.queryByText("No documents match.")).toBeNull();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 documents");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "   " } });
    expect(screen.queryByText("No documents match.")).toBeNull();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 documents");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: " Pass28 " } });
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("2 of 3 documents");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "" } });
    expect(screen.queryByRole("button", { name: "Draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ready" })).toBeNull();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 documents");
  });
});

function walkthrough(overrides: Partial<Walkthrough> = {}): Walkthrough {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Main house",
    address: "10 Main St",
    status: "field-ready",
    updated_at: "2026-05-29T12:00:00Z",
    stats: {
      floors: 1,
      nodes: 2,
      notes: 3,
      photos: 4,
      audioMs: 5000,
      fileFormat: "pdf",
    },
    ...overrides,
  };
}

function baseProps(): ComponentProps<typeof HomeIndex> {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-05-29T12:00:00Z"),
    walkthroughs: [walkthrough()],
    templates: [],
    selectMode: false,
    selectedIds: new Set<string>(),
    deleteError: null,
    onToggleSelect: vi.fn(),
    onOpenWalkthrough: vi.fn(),
    onEnterSelectMode: vi.fn(),
    onExitSelectMode: vi.fn(),
    onDeleteSelected: vi.fn(),
    onShareSelected: vi.fn(),
    hasMoreWalkthroughs: false,
    isLoadingMoreWalkthroughs: false,
    loadMoreWalkthroughsError: null,
    onLoadMoreWalkthroughs: vi.fn(),
    onJumpToTemplates: vi.fn(),
    onUpload: vi.fn(),
    uploadDisabled: false,
    uploadError: null,
    onRetryUpload: vi.fn(),
  };
}
