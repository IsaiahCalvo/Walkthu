// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OwnContextMenu } from "./own-context-menu";

beforeEach(() => {
  render(
    <>
      <OwnContextMenu />
      <p>Empty space</p>
      <a href="https://example.com/plan">A link</a>
      <input aria-label="Name" />
      <div onContextMenu={(event) => event.preventDefault()}>A row</div>
    </>,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** True when the browser would have opened its own menu. */
const browserMenu = (target: Element) => fireEvent.contextMenu(target, { clientX: 40, clientY: 40 });

it("shows nothing on empty space, and never the browser's own menu", () => {
  expect(browserMenu(screen.getByText("Empty space"))).toBe(false);
  expect(browserMenu(document.body)).toBe(false);
  expect(screen.queryByRole("menu")).toBeNull();
});

it("leaves a field its spelling menu, and a row its own", () => {
  expect(browserMenu(screen.getByLabelText("Name"))).toBe(true);
  expect(browserMenu(screen.getByText("A row"))).toBe(false);
  expect(screen.queryByRole("menu")).toBeNull();
});

it("offers Open link and Copy link on a link", async () => {
  expect(browserMenu(screen.getByText("A link"))).toBe(false);
  await waitFor(() => screen.getByRole("menu"));
  expect(screen.getAllByRole("menuitem").map((row) => row.textContent)).toEqual(["Open link", "Copy link"]);
  fireEvent.wheel(window);
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
});
