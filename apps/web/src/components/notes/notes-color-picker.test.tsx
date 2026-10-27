// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NotesColorPicker } from "./notes-color-picker";

afterEach(cleanup);

it.each([
  ["Preset colors", 4], ["Preset colors", 8],
  ["Color grid", 4], ["Color grid", 8],
] as const)("moves vertically through %s with %i rendered columns without changing paint", (name, columns) => {
  const changed = vi.fn();
  render(<NotesColorPicker color="#ff0000" opacity={1} onChange={changed} />);
  const group = screen.getByRole("group", { name });
  group.style.setProperty("--swatch-columns", String(columns));
  const buttons = within(group).getAllByRole("button");
  buttons[0].focus();
  fireEvent.keyDown(buttons[0], { key: "ArrowDown" });
  const next = columns % buttons.length;
  expect(document.activeElement).toBe(buttons[next]);
  fireEvent.keyDown(buttons[next], { key: "ArrowUp" });
  expect(document.activeElement).toBe(buttons[0]);
  fireEvent.keyDown(buttons[0], { key: "ArrowRight" });
  expect(document.activeElement).toBe(buttons[1]);
  expect(changed).not.toHaveBeenCalled();
});
