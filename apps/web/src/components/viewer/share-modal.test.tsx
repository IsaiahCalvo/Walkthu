// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listShareLinksActionMock = vi.fn();

vi.mock("@/app/actions/share-actions", () => ({
  createShareLinkAction: vi.fn(),
  listShareLinksAction: (...args: unknown[]) => listShareLinksActionMock(...args),
  revokeShareLinkAction: vi.fn(),
  inviteViewerAction: vi.fn(),
}));

vi.mock("@/lib/use-web-feature", () => ({
  useWebFeatureOn: () => false,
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
