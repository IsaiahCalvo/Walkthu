// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";

vi.mock("./tiptap-editor", () => {
  throw new Error("editor chunk failed");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DeferredTipTapEditor", () => {
  it("shows a recoverable error when the editor chunk fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <DeferredTipTapEditor
        content=""
        placeholder="Notes"
        density="compact"
        onChange={vi.fn()}
      />,
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn’t load notes editor",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(consoleError).toHaveBeenCalledWith("[notes:editor-load-failed]");
  });
});
