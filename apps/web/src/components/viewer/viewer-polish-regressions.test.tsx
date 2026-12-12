// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhoneHeaderPages } from "./phone-header-pages";
import { ZoomFitMenu } from "./zoom-fit-menu";
import { MENU_EXIT_MS } from "./use-exit-presence";
import { GlobalWorkspaceRail } from "./pin-layer/global-workspace-rail";
import { TipTapEditor } from "./pin-layer/tiptap-editor";
import { ShareModal } from "./share-modal";

vi.mock("@/lib/use-web-feature", () => ({
  useWebFeatureOn: (key: string) => key === "view-strip",
}));
vi.mock("@/components/use-dialog-exit", () => ({ useNativeDialogPresence: vi.fn() }));
vi.mock("@/app/actions/share-actions", () => ({
  createShareLinkAction: vi.fn(),
  listShareLinksAction: vi.fn(async () => ({ ok: true, active: [], revoked: [] })),
  revokeShareLinkAction: vi.fn(),
  inviteViewerAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const fitActions = { onFitPage: vi.fn(), onFitWidth: vi.fn(), onFitHeight: vi.fn() };

describe("Walkthru viewer polish", () => {
  it("keeps the short right strip bounded and lets its full controls scroll", () => {
    render(
      <GlobalWorkspaceRail
        open={false}
        activeTab="notes"
        onOpenChange={vi.fn()}
        onSelectTab={vi.fn()}
        railControls={<button type="button">Next page</button>}
      >
        Notes
      </GlobalWorkspaceRail>,
    );
    const strip = screen.getByRole("button", { name: "Notes" }).parentElement?.parentElement;
    expect(strip).toContainElement(screen.getByRole("button", { name: "Next page" }));
    expect(strip).toHaveClass("min-h-0", "max-h-full", "[@media(max-height:640px)]:overflow-y-auto");
    expect(screen.getByRole("button", { name: "Next page" }).parentElement).toHaveClass("shrink-0");
  });

  it("renders the editor hint only for an empty note and lets the full toolbar wrap", async () => {
    const placeholder = "Notes for the whole walkthrough";
    const props = { density: "full" as const, onChange: vi.fn(), placeholder };
    const { container, rerender } = render(<TipTapEditor {...props} content={null} />);
    await screen.findByTestId("tiptap-toolbar-full");
    expect(container.querySelector(".ProseMirror > p.is-editor-empty")).toHaveAttribute(
      "data-placeholder",
      placeholder,
    );
    const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");
    expect(css).toMatch(/\.ProseMirror > \.is-editor-empty:first-child::before\s*\{\s*content: attr\(data-placeholder\)/);
    expect(screen.getByTestId("tiptap-toolbar-full")).toHaveClass("flex-wrap");

    rerender(<TipTapEditor {...props} content="A saved note" />);
    expect(screen.getByText("A saved note")).toBeInTheDocument();
    expect(container.querySelector(".ProseMirror .is-editor-empty")).toBeNull();
  });

  it("gives the Share close control a 44px phone and coarse-pointer target", async () => {
    const onClose = vi.fn();
    render(<ShareModal walkthroughId="walk-1" open onClose={onClose} />);
    const close = await screen.findByLabelText("Close share dialog");
    expect(close).toHaveClass("max-sm:h-11", "max-sm:w-11", "pointer-coarse:h-11", "pointer-coarse:w-11");
    expect(close.querySelector("svg")).toHaveAttribute("width", "13");
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps the desktop rail View card mounted for the fade out and makes it inert", () => {
    vi.useFakeTimers();
    render(<ZoomFitMenu placement="rail" railOpen={false} zoomMode="fit-page" {...fitActions} />);
    const trigger = screen.getByRole("button", { name: "View" });
    fireEvent.click(trigger);

    const card = screen.getByRole("dialog", { name: "View" });
    expect(card.className).toContain("wt-view-in_var(--motion-menu)");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(card).toHaveAttribute("inert");
    expect(card.className).toContain("wt-view-out_var(--motion-menu-exit)");
    act(() => vi.advanceTimersByTime(MENU_EXIT_MS - 1));
    expect(card).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(card).not.toBeInTheDocument();
  });

  it("returns keyboard focus from the phone View dialog to its chevron on Escape", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-device-width: 599px"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    render(
      <PhoneHeaderPages
        activePageNumber={1}
        pageCount={2}
        scale={1}
        zoomMode="fit-page"
        onPageNumberChange={vi.fn()}
        onZoomIn={vi.fn()}
        onZoomOut={vi.fn()}
        {...fitActions}
      />,
    );
    const trigger = screen.getByRole("button", { name: "View" });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "View" });
    const zoomIn = within(dialog).getByRole("button", { name: "Zoom in" });
    zoomIn.focus();
    fireEvent.keyDown(zoomIn, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});
