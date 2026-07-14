// @vitest-environment jsdom
import { act } from "react";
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
  it("renders and triggers the load-more control for paged walkthroughs", () => {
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

    expect(screen.getByText(/Index/).textContent).toContain("1+ walkthrough");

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
