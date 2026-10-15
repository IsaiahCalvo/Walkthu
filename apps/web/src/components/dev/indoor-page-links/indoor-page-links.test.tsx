// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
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
describe("page link prototype", () => {
  it("shows already-connected pages and stages a new reciprocal connection", () => {
    render(<IndoorPageLinks />);
    expect(
      screen.getByRole("button", {
        name: "Manage right connection to Sheet 2",
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Connect page bottom" }),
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
    expect(
      screen.getByRole("button", {
        name: "Manage bottom connection to Sheet 3",
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Manage bottom connection to Sheet 3",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Open Sheet 3/,
      }),
    );
    expect(
      screen.getByRole("button", { name: "Manage top connection to Sheet 1" }),
    ).toBeTruthy();
  });
  it("requires an unlink review before clearing an occupied edge", () => {
    render(<IndoorPageLinks />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Manage right connection to Sheet 2",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Unlink connection" }));
    expect(screen.getByText("Remove this connection?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep connection" }));
    expect(
      screen.getByRole("button", { name: "Unlink connection" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unlink connection" }));
    fireEvent.click(screen.getByRole("button", { name: "Unlink both pages" }));
    expect(
      screen.getByRole("button", { name: "Connect page right" }),
    ).toBeTruthy();
  });
  it("searches candidate titles and preserves unknown floor status", () => {
    render(<IndoorPageLinks />);
    fireEvent.click(
      screen.getByRole("button", { name: "Connect page bottom" }),
    );
    fireEvent.change(screen.getByRole("searchbox", { name: "Find a page" }), {
      target: { value: "Annex" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sheet 6, Annex/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Add pending connection" }),
    );
    expect(screen.getByRole("status").textContent).toContain(
      "floor confirmation pending",
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Manage bottom connection to Sheet 6",
      }),
    );
    expect(screen.getByText("Pending floor confirmation")).toBeTruthy();
  });
  it("shows the exact occupied connection before replacement", () => {
    render(<IndoorPageLinks />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Manage right connection to Sheet 2",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Choose a different page" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Sheet 3, West wing/ }));
    expect(screen.getByText("Replace 1 existing connection")).toBeTruthy();
    expect(screen.getByText(/Sheet 1 → Sheet 2 will be unlinked/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("button", {
        name: "Manage right connection to Sheet 2",
      }),
    ).toBeTruthy();
  });
});
