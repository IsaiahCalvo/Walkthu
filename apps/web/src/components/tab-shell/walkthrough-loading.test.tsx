// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { WalkthroughLoading } from "./walkthrough-loading";
import { clearOpeningChrome, readOpeningChrome } from "../viewer/opening-chrome-state";

vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
afterEach(() => { cleanup(); clearOpeningChrome("opening-test"); });

it("renders the real chrome in the first server response before PDF code or data arrives", () => {
  const html = renderToString(<WalkthroughLoading walkthroughId="opening-test" name="QA" />);
  for (const label of ["Pan tool", "Select tool", "Shape tools", "Pages", "Search Text", "Bookmarks", "Notes", "Media", "Audio", "Summary", "Export annotated PDF"]) {
    expect(html).toContain(`aria-label="${label}"`);
  }
  expect(html).toContain('data-quiet-loading="true"');
  expect(html).not.toContain("<canvas");
});

it("keeps tool and rail choices made while the document loads", () => {
  render(<WalkthroughLoading walkthroughId="opening-test" name="QA" />);
  fireEvent.click(screen.getByLabelText("Shape tools"));
  fireEvent.click(screen.getByLabelText("Pages"));
  fireEvent.click(screen.getByLabelText("Notes"));
  expect(readOpeningChrome("opening-test")).toMatchObject({ tool: "shape-rect", left: "sheets", right: "notes" });
  expect(screen.getByRole("button", { name: "Shape tools" }).getAttribute("aria-pressed")).toBe("true");
});
