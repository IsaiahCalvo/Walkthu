// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/share-actions", () => ({ inviteViewerAction: vi.fn() }));

import { ShareTabStrip } from "./share-modal-sections";

afterEach(cleanup);

// #645: Send invite emailed no one, and the invitee got an editor whose every
// change failed. The tab stays hidden until invites work end to end.
describe("Share tabs", () => {
  it("don't offer Invite by email", () => {
    render(<ShareTabStrip section="public-link" onSectionChange={vi.fn()} guestLinksOn />);
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Public link", "Guest edit"]);
  });
});
