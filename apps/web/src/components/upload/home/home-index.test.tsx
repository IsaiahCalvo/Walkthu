// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
      />,
    );

    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("1+ file");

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
      />,
    );

    const button = screen.getByRole("button", { name: "Loading..." });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows each row's Last edited as Survey does: the time over the date (KAL-907)", () => {
    const originalTimezone = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      render(
        <HomeIndex
          {...baseProps()}
          walkthroughs={[
            walkthrough({ updated_at: "2026-06-04T16:41:00Z" }),
            walkthrough({
              id: "00000000-0000-4000-8000-000000000002",
              name: "Threshold document",
              updated_at: "2026-07-06T00:05:00Z",
            }),
          ]}
        />,
      );
      const edited = Array.from(document.querySelectorAll('[data-ledger-cell="edited"]')).map(
        (cell) => Array.from(cell.children).map((line) => line.textContent),
      );
      expect(edited).toEqual([
        ["12:05 AM", "Jul 6, 2026"],
        ["4:41 PM", "Jun 4, 2026"],
      ]);
      expect(document.body.textContent).not.toMatch(/\bago\b/);
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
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
    // Escape gives the drag up (#1068).
    fireEvent.keyDown(window, { key: "Escape" });
    expect(list.getAttribute("data-state")).toBe("idle");
    fireEvent.dragOver(list, { dataTransfer: { types: ["Files"], files: [file] } });
    fireEvent.drop(list, { dataTransfer: { types: ["Files"], files: [file] } });
    expect(onUpload).toHaveBeenCalledTimes(2);
    expect(list.getAttribute("data-state")).toBe("idle");
  });

  it("takes no file while an upload is running", () => {
    const onUpload = vi.fn();
    render(<HomeIndex {...baseProps()} onUpload={onUpload} uploading />);
    expect((screen.getByTestId("home-upload-button") as HTMLButtonElement).disabled).toBe(true);
    const file = new File(["%PDF"], "Level 3.pdf", { type: "application/pdf" });
    fireEvent.drop(screen.getByTestId("dropzone"), { dataTransfer: { types: ["Files"], files: [file] } });
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("shows the first-walkthrough empty state in the list's card before any document", () => {
    const onJumpToTemplates = vi.fn();
    render(<HomeIndex {...baseProps()} walkthroughs={[]} onJumpToTemplates={onJumpToTemplates} />);
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("0 files");
    expect(screen.getByTestId("home-first-walkthrough")).toBeTruthy();
    expect(screen.getByTestId("select-mode-toggle").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Set up a template" }));
    expect(onJumpToTemplates).toHaveBeenCalledTimes(1);
  });

  it("offers a new account the sample drawing, as Survey does", () => {
    const open = vi.fn();
    const view = render(<HomeIndex {...baseProps()} walkthroughs={[]} sample={{ busy: false, open }} />);
    fireEvent.click(screen.getByRole("button", { name: "Try a sample drawing" }));
    expect(open).toHaveBeenCalledTimes(1);
    view.rerender(<HomeIndex {...baseProps()} walkthroughs={[]} sample={{ busy: true, open }} />);
    expect(screen.getByRole("button", { name: "Opening sample…" })).toBeTruthy();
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
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 files");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "Pass28" } });
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("2 files");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "zzz" } });
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("0 files");
    expect(screen.getByText("No documents match your search")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.queryByText("No documents match your search")).toBeNull();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 files");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "   " } });
    expect(screen.queryByText("No documents match your search")).toBeNull();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 files");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: " Pass28 " } });
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("2 files");

    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "" } });
    expect(screen.queryByRole("button", { name: "Draft" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ready" })).toBeNull();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 files");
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
  };
}
