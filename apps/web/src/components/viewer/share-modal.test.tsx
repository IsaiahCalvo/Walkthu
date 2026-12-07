// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listShareLinksActionMock = vi.fn();

vi.mock("@/app/actions/share-actions", () => ({
  createShareLinkAction: vi.fn(),
  listShareLinksAction: (...args: unknown[]) => listShareLinksActionMock(...args),
  revokeShareLinkAction: vi.fn(),
  inviteViewerAction: vi.fn(),
}));

vi.mock("@/lib/use-web-feature", () => ({
  useWebFeatureOn: () => true,
}));

vi.mock("./guest-links-section", () => ({
  GuestLinksSection: () => <div>Guest link options</div>,
}));

import { ShareModal } from "./share-modal";

describe("ShareModal (#412)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom <dialog> does not implement showModal/close natively.
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps the header and Done outside the short-screen scroll area", () => {
    listShareLinksActionMock.mockReturnValue(new Promise(() => {}));
    const onClose = vi.fn();
    render(<ShareModal walkthroughId="walk-1" open onClose={onClose} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog.classList).toContain("open:flex");
    const close = screen.getByRole("button", { name: "Close share dialog" });
    expect(close.classList).toContain("max-sm:h-11");
    expect(close.classList).toContain("max-sm:w-11");
    expect(close.parentElement?.classList).toContain("[&>button]:h-11");
    expect(dialog.classList).toContain("h-[min(520px,calc(100dvh-32px))]");
    const content = screen.getByRole("heading", { name: "Create new link" })
      .closest("section")?.parentElement;
    expect(content?.parentElement).toBe(dialog);
    expect(content?.classList).toContain("min-h-0");
    expect(content?.classList).toContain("flex-1");
    expect(content?.classList).toContain("overflow-y-auto");
    const heading = screen.getByRole("heading", { name: "Share walkthrough" });
    const done = screen.getByRole("button", { name: "Done" });
    expect(content?.contains(heading)).toBe(false);
    expect(content?.contains(done)).toBe(false);
    fireEvent.click(screen.getByRole("tab", { name: "Guest edit" }));
    expect(screen.getByText("Guest link options").parentElement).toBe(content);
    expect(screen.getByRole("heading", { name: "Share walkthrough" })).toBe(heading);
    expect(dialog.classList).toContain("h-[min(520px,calc(100dvh-32px))]");
    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("makes Share tabs and expiry fields taller on coarse pointers", () => {
    listShareLinksActionMock.mockReturnValue(new Promise(() => {}));
    render(<ShareModal walkthroughId="walk-1" open onClose={vi.fn()} />);

    for (const tab of screen.getAllByRole("tab")) {
      expect(tab.classList).toContain("pointer-coarse:min-h-11");
    }
    const expiry = screen.getByRole("combobox", { name: "Expiry" });
    expect(expiry.classList).toContain("pointer-coarse:min-h-11");
    fireEvent.change(expiry, { target: { value: "custom" } });
    expect(screen.getByLabelText("Expiry date").classList).toContain("pointer-coarse:min-h-11");
  });

  it("shows the active link count once and keeps Create link enabled with active primary orange styling while loading", () => {
    // Keep the initial list fetch pending to verify Create link is not dimmed/disabled.
    listShareLinksActionMock.mockReturnValue(new Promise(() => {}));

    render(<ShareModal walkthroughId="walk-1" open onClose={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Active links (0)" })).toBeTruthy();
    expect(screen.queryByText(/0 active links/i)).toBeNull();

    const createButton = screen.getByRole("button", { name: "Create link" }) as HTMLButtonElement;
    expect(createButton.disabled).toBe(false);
    expect(createButton.className).toContain("bg-[var(--accent)]");
    expect(createButton.getAttribute("data-tone")).toBe("accent");
  });
});
