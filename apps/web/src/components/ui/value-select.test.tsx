// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ValueSelect } from "./value-select";

afterEach(cleanup);

const options = [{ value: "a", label: "Letter" }, { value: "b", label: "Legal" }, { value: "c", label: "Tabloid" }] as const;

it("opens on the picked row, moves with the arrows and picks", async () => {
  const onChange = vi.fn();
  render(<ValueSelect label="Page size" value="b" options={options} onChange={onChange} />);
  const field = screen.getByRole("button", { name: "Page size" });
  expect(field.textContent).toBe("Legal");
  fireEvent.keyDown(field, { key: "ArrowDown" });
  const picked = screen.getByRole("option", { name: "Legal" });
  expect(document.activeElement).toBe(picked);
  fireEvent.keyDown(picked, { key: "ArrowDown" });
  expect(document.activeElement).toBe(screen.getByRole("option", { name: "Tabloid" }));
  fireEvent.click(document.activeElement!);
  expect(onChange).toHaveBeenCalledWith("c");
  expect(document.activeElement).toBe(field);
  await waitFor(() => expect(screen.queryByText("Letter")).toBeNull());
});

it("closes on Escape and on a press outside, and never picks the same value twice", () => {
  const onChange = vi.fn();
  render(<ValueSelect label="Page size" value="a" options={options} onChange={onChange} />);
  const field = screen.getByRole("button", { name: "Page size" });
  fireEvent.click(field);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(field.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(field);
  fireEvent.click(field);
  fireEvent.pointerDown(document.body);
  expect(field.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(field);
  fireEvent.click(screen.getByRole("option", { name: "Letter" }));
  expect(onChange).not.toHaveBeenCalled();
});

it("puts each group's rows under its heading, and a line before rows with none", () => {
  render(<ValueSelect label="Category" value="door" onChange={() => {}} options={[
    { value: "", label: "No category" },
    { value: "door", label: "Door", group: "Security devices" },
    { value: "cam", label: "Camera", group: "Security devices" },
    { value: "new", label: "New Category" },
  ]} />);
  fireEvent.click(screen.getByRole("button", { name: "Category" }));
  const list = screen.getByRole("listbox", { name: "Category" });
  expect(Array.from(list.querySelectorAll("button, .value-select-group, .value-select-line"), (row) => row.textContent))
    .toEqual(["No category", "Security devices", "Door", "Camera", "", "New Category"]);
});

it("is the app's only browser drop-down: nothing else draws a <select>", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = join(process.cwd(), "src/components");
  const drawn = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.includes(".test.") && !file.startsWith("tracker-lab"))
    .filter((file) => /<select[\s>]/.test(readFileSync(join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")));
  // New / Import draws a phone's own list under Survey's 13px words (newImport.css); a computer gets ValueSelect there too.
  expect(drawn.sort()).toEqual([join("ui", "value-select.tsx"), join("upload", "home", "new-document-picker.tsx")]);
});

it("says the picked value to a screen reader, beside its name", () => {
  render(<ValueSelect label="Page size" value="b" options={options} onChange={vi.fn()} />);
  const field = screen.getByRole("button", { name: "Page size" });
  expect(document.getElementById(field.getAttribute("aria-describedby")!)?.textContent).toBe("Legal");
});
