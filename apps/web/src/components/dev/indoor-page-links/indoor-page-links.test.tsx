// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { isInaccessible } from "@testing-library/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IndoorPageLinks } from "./indoor-page-links";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement,
  ) {
    this.setAttribute("open", "");
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  });
});
afterEach(cleanup);
function renderPageCanvas() {
  render(<IndoorPageLinks />);
  const canvas = within(screen.getByRole("region", { name: "Page connection canvas" }));
  // Four stable edge buttons update their labels as links/page change. Do the visible-role
  // discovery once, rather than recomputing every sibling's accessible name for each click.
  const edges = canvas.getAllByRole("button");
  return {
    ...canvas,
    edge(name: string) {
      const matches = edges.filter(button => button.getAttribute("aria-label") === name);
      expect(matches).toHaveLength(1);
      expect(matches[0].isConnected).toBe(true);
      expect(isInaccessible(matches[0])).toBe(false);
      return matches[0];
    },
  };
}
describe("page link prototype", () => {
  it("shows already-connected pages and stages a new reciprocal connection", () => {
    const canvas = renderPageCanvas();
    expect(
      canvas.edge("Manage right connection to Sheet 2"),
    ).toBeTruthy();
    fireEvent.click(
      canvas.edge("Connect page bottom"),
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Connect a page below" }),
    ).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Sheet 3, West wing/ }),
    );
    expect(
      within(dialog).getByText(/Below edge connects to the top edge/),
    ).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Connect pages" }),
    );
    const bottomConnection = canvas.edge("Manage bottom connection to Sheet 3");
    expect(bottomConnection).toBeTruthy();
    fireEvent.click(bottomConnection);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Open Sheet 3/,
      }),
    );
    expect(
      canvas.edge("Manage top connection to Sheet 1"),
    ).toBeTruthy();
  });
  it("requires an unlink review before clearing an occupied edge", () => {
    const canvas = renderPageCanvas();
    fireEvent.click(
      canvas.edge("Manage right connection to Sheet 2"),
    );
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Unlink connection" }));
    expect(dialog.getByText("Remove this connection?")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Keep connection" }));
    expect(
      dialog.getByRole("button", { name: "Unlink connection" }),
    ).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Unlink connection" }));
    fireEvent.click(dialog.getByRole("button", { name: "Unlink both pages" }));
    expect(
      canvas.edge("Connect page right"),
    ).toBeTruthy();
  });
  it("searches candidate titles and preserves unknown floor status", () => {
    const canvas = renderPageCanvas();
    fireEvent.click(
      canvas.edge("Connect page bottom"),
    );
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByRole("searchbox", { name: "Find a page" }), {
      target: { value: "Annex" },
    });
    fireEvent.click(dialog.getByRole("button", { name: /Sheet 6, Annex/ }));
    fireEvent.click(
      dialog.getByRole("button", { name: "Add pending connection" }),
    );
    expect(canvas.getByRole("status").textContent).toContain(
      "floor confirmation pending",
    );
    fireEvent.click(
      canvas.edge("Manage bottom connection to Sheet 6"),
    );
    expect(
      within(screen.getByRole("dialog")).getByText("Pending floor confirmation"),
    ).toBeTruthy();
  });
  it("shows the exact occupied connection before replacement", () => {
    const canvas = renderPageCanvas();
    fireEvent.click(
      canvas.edge("Manage right connection to Sheet 2"),
    );
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(
      dialog.getByRole("button", { name: "Choose a different page" }),
    );
    fireEvent.click(dialog.getByRole("button", { name: /Sheet 3, West wing/ }));
    expect(dialog.getByText("Replace 1 existing connection")).toBeTruthy();
    expect(dialog.getByText(/Sheet 1 → Sheet 2 will be unlinked/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(
      canvas.edge("Manage right connection to Sheet 2"),
    ).toBeTruthy();
  });
});
