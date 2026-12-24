// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DocumentLockedNote } from "./document-locked-note";

afterEach(cleanup);

it("says a locked document is signed off, with its label, and shows nothing on an open one", () => {
  const { rerender } = render(<DocumentLockedNote lock={{ lockedAt: "2026-12-24T12:00:00Z", lockedBy: "me", label: "Final v1" }} />);
  expect(screen.getByRole("status").textContent)
    .toBe("Document locked. Signed off on Dec 24, 2026. Label: “Final v1”. Edits are disabled.");
  rerender(<DocumentLockedNote lock={null} />);
  expect(screen.queryByRole("status")).toBeNull();
});
