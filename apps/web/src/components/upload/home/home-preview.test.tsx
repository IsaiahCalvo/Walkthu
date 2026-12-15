// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";
import { stubPhoneMedia } from "@/test/phone-media";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("Documents preview, built as Survey's (KAL-907)", () => {
  it("names the section Documents and opens previewing the first row", () => {
    render(<HomeIndex {...props()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Documents" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Search documents")).toBeTruthy();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("2 documents");
    const pane = screen.getByTestId("walkthrough-preview");
    expect(within(pane).getByText("Preview")).toBeTruthy();
    expect(within(pane).getByRole("heading", { name: "Lobby" })).toBeTruthy();
    expect(within(pane).getByText("Double-click a row to open it")).toBeTruthy();
    expect(card("w1").getAttribute("data-picked")).toBe("true");
  });

  it("picks a row on a click and shows it in the pane without opening it", () => {
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.click(card("w2"));
    const pane = screen.getByTestId("walkthrough-preview");
    expect(within(pane).getByRole("heading", { name: "Level 2" })).toBeTruthy();
    // Survey's meta line: Project · Size; then its dates, never a status.
    expect(within(pane).getByTestId("walkthrough-preview-meta").textContent).toBe("Hospital wing · 3.1 KB");
    expect(within(pane).getByText("Last edited").nextElementSibling?.textContent).toBe("May 29, 2026");
    expect(within(pane).getByText("Created").nextElementSibling?.textContent).toBe("May 1, 2026");
    expect(within(pane).queryByText("Status")).toBeNull();
    expect(within(pane).queryByText("Nodes")).toBeNull();
    expect(card("w2").getAttribute("data-picked")).toBe("true");
    expect(card("w1").getAttribute("data-picked")).toBeNull();
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
  });

  it("opens on a double-click, on Enter and from the pane's Open", () => {
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.doubleClick(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenLastCalledWith("w2", "Level 2");
    fireEvent.keyDown(card("w1"), { key: "Enter" });
    expect(onOpenWalkthrough).toHaveBeenLastCalledWith("w1", "Lobby");
    fireEvent.click(card("w2"));
    fireEvent.click(screen.getByTestId("walkthrough-preview-open"));
    expect(onOpenWalkthrough).toHaveBeenLastCalledWith("w2", "Level 2");
    expect(onOpenWalkthrough).toHaveBeenCalledTimes(3);
  });

  it("closes the pane, and a click on a row brings it back", () => {
    render(<HomeIndex {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(screen.queryByTestId("walkthrough-preview")).toBeNull();
    expect(card("w1").getAttribute("data-picked")).toBeNull();
    fireEvent.click(card("w2"));
    expect(within(screen.getByTestId("walkthrough-preview")).getByRole("heading", { name: "Level 2" })).toBeTruthy();
  });

  it("still toggles the pick in Select mode", () => {
    const onToggleSelect = vi.fn();
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ selectMode: true, onToggleSelect, onOpenWalkthrough })} />);
    fireEvent.click(card("w2"));
    fireEvent.doubleClick(card("w2"));
    expect(onToggleSelect).toHaveBeenCalledWith("w2");
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
  });

  it("opens on a finger tap, as Survey's tablet list does", () => {
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.pointerDown(card("w2"), { pointerType: "touch" });
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("keeps tap-to-open and shows no pane in the phone layout", () => {
    stubPhoneMedia(true);
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    expect(screen.queryByTestId("walkthrough-preview")).toBeNull();
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("shows one pane in a desktop window too narrow for two; a mouse click picks, a double-click opens (D2)", () => {
    stubPhoneMedia(false, { narrowDesk: true });
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    expect(screen.queryByTestId("walkthrough-preview")).toBeNull();
    // Still the desktop layout: the column heads stay.
    expect(screen.getByTestId("home-ledger-head")).toBeTruthy();
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
    fireEvent.doubleClick(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("opens on a tap on the phone, but a modified click there still never opens (D2)", () => {
    stubPhoneMedia(true);
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.click(card("w2"), { shiftKey: true });
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("picks a card in the grid too", () => {
    window.localStorage.setItem("walkthrough.homeLayout", "grid");
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.click(card("w2"));
    expect(within(screen.getByTestId("walkthrough-preview")).getByRole("heading", { name: "Level 2" })).toBeTruthy();
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
    fireEvent.doubleClick(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });
});

function card(id: string): HTMLElement {
  return document.querySelector(`[data-walkthrough-card='${id}']`) as HTMLElement;
}

function walkthrough(overrides: Partial<Walkthrough>): Walkthrough {
  return {
    id: "w1",
    name: "Lobby",
    address: null,
    status: "field-ready",
    updated_at: "2026-05-29T12:00:00Z",
    stats: { floors: 1, nodes: 2, notes: 0, photos: 4, audioMs: 0, fileFormat: "pdf" },
    ...overrides,
  };
}

function props(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}): ComponentProps<typeof HomeIndex> {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-05-29T12:00:00Z"),
    walkthroughs: [
      walkthrough({}),
      walkthrough({
        id: "w2",
        name: "Level 2",
        address: "12 Elm St",
        project: { id: "p1", name: "Hospital wing" },
        size_bytes: 3140,
        created_at: "2026-05-01T12:00:00Z",
        stats: { floors: 2, nodes: 7, notes: 0, photos: 1, audioMs: 65000, fileFormat: "pdf" },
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
    ...overrides,
  };
}
