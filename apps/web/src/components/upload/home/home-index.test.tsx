// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";

afterEach(() => {
  cleanup();
});

describe("HomeIndex", () => {
  it("renders and triggers the load-more control for paged walkthroughs", () => {
    const onLoadMoreWalkthroughs = vi.fn();

    render(
      <HomeIndex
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

    expect(screen.getByText(/Index/).textContent).toContain("1+ walkthrough");

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(onLoadMoreWalkthroughs).toHaveBeenCalledTimes(1);
  });

  it("disables load-more while the next page is loading", () => {
    render(
      <HomeIndex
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

  it("shrinks the initially mounted walkthrough cards for large client pages", () => {
    const walkthroughs = Array.from({ length: 30 }, (_, index) =>
      walkthrough({
        id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        name: `Walkthrough ${index + 1}`,
      }),
    );

    render(
      <HomeIndex
        walkthroughs={walkthroughs}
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
        hasMoreWalkthroughs={false}
        isLoadingMoreWalkthroughs={false}
        loadMoreWalkthroughsError={null}
        onLoadMoreWalkthroughs={vi.fn()}
        onJumpToTemplates={vi.fn()}
        onUpload={vi.fn()}
        uploadDisabled={false}
        uploadError={null}
        onRetryUpload={vi.fn()}
      />,
    );

    expect(screen.getByText("Walkthrough 24")).toBeTruthy();
    expect(screen.queryByText("Walkthrough 25")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));

    expect(screen.getByText("Walkthrough 30")).toBeTruthy();
  });
});

function walkthrough(overrides: Partial<Walkthrough> = {}): Walkthrough {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Main house",
    address: "10 Main St",
    status: "synced",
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
