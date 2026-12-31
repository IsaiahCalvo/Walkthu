// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { NodeDock } from "./node-dock";

afterEach(cleanup);

const category = (name: string) => ({ id: name, name, color: "#ff0000", fill_color: null }) as unknown as NodeTypeRecord;
const dock = (names: string[], picked: string | null = null, onNodeTypeChange = vi.fn()) => (
  <NodeDock
    templates={[]}
    fallbackNodeTypes={names.map(category)}
    selectedTemplateId={null}
    selectedNodeTypeId={picked}
    onTemplateChange={vi.fn()}
    onNodeTypeChange={onNodeTypeChange}
    visibleTileLimit={5}
  />
);
const SEVEN = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];

it("has no More button when every category is in the row (KAL-1018)", () => {
  render(dock(SEVEN.slice(0, 5)));
  expect(screen.queryByRole("button", { name: /More categories/ })).toBeNull();
});

it("names the category picked in the list, so the row says what the next Node is (KAL-1018)", () => {
  const pick = vi.fn();
  const { rerender } = render(dock(SEVEN, null, pick));
  const more = screen.getByRole("button", { name: "More categories" });
  expect(more.textContent).toBe("+2");
  fireEvent.click(more);
  fireEvent.click(screen.getByText("Seven"));
  expect(pick).toHaveBeenCalledWith("Seven");
  rerender(dock(SEVEN, "Seven", pick));
  expect(screen.getByRole("button", { name: "More categories, Seven picked" }).textContent).toBe("+2Seven");
  rerender(dock(SEVEN, "Two", pick));
  expect(screen.getByRole("button", { name: "More categories" }).textContent).toBe("+2");
});
