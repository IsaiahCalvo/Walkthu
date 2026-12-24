// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { useGroupSheetBinding } from "./group-style-row";
import { PhoneToolStrip } from "./phone-tool-strip";
import type { ToolSheetBinding } from "./phone-tool-sheet";
import { groupStyle } from "./selection/group-style";
import type { QuickBarMark } from "./selection/selection-quick-bar";

const shape = (kind: string, patch: Partial<AnnotationStroke> = {}, extra: object = {}) => ({
  kind: "pen" as const,
  stroke: { color: "#ff0000", widthPx: 4, opacity: 1, points: [], shape: { kind, ...extra }, ...patch } as AnnotationStroke,
});

let binding: ToolSheetBinding;
const onStyle = vi.fn();
function Strip({ marks = [], pdf }: { marks?: ReturnType<typeof shape>[]; pdf?: QuickBarMark[] }) {
  binding = useGroupSheetBinding(groupStyle(marks, pdf), onStyle)!;
  return <PhoneToolStrip binding={binding} picked />;
}

afterEach(() => {
  cleanup();
  onStyle.mockClear();
});

it("shows several marks on the phone strip and writes a choice to all of them", () => {
  render(<Strip marks={[shape("rect"), shape("ellipse", { widthPx: 9, lineStyle: "dashed" })]} />);
  expect(screen.getByTestId("markup-width-pill").textContent).toContain("Mixed");
  expect(screen.getByTestId("markup-style-pill").textContent).toContain("Mixed");
  fireEvent.click(screen.getByTestId("markup-style-pill").querySelector("button") ?? screen.getByTestId("markup-style-pill"));
  fireEvent.click(screen.getByRole("option", { name: /^Dotted/ }));
  expect(onStyle).toHaveBeenCalledWith({ lineStyle: "dotted" }, { phase: undefined, several: "box" });
});

it("an opacity drag leaves each mark's own colour alone", () => {
  render(<Strip marks={[shape("rect"), shape("rect", { color: "#0000ff" })]} />);
  binding.set({ color: "#ff0000", opacity: 0.4 }, { phase: "preview" });
  binding.set({ color: "#ff0000", opacity: 0.3 }, { phase: "commit" });
  expect(onStyle.mock.calls).toEqual([
    [{ opacity: 0.4 }, { phase: "preview", several: "box" }],
    [{ opacity: 0.3 }, { phase: "commit", several: "box" }],
  ]);
});

it("offers line ends when any mark has them", () => {
  render(<Strip marks={[shape("line"), shape("arrow", {}, { arrowheadStyle: "open" })]} />);
  expect(binding.values).toMatchObject({ endArrowhead: "none", measure: false });
  cleanup();
  render(<Strip marks={[shape("line"), shape("rect")]} />);
  expect(binding.values.endArrowhead).toBe("none");
  cleanup();
  render(<Strip marks={[shape("rect"), shape("rect")]} />);
  expect(binding.values.endArrowhead).toBeUndefined();
});

it("shows a PDF's own mark, and no width for one on the page's words", () => {
  const ink = { color: "#ff0000", opacity: 1, widthPx: 4, fillable: false, locked: false, lineStyles: [] };
  render(<Strip pdf={[{ ...ink, tool: "shape-rect", fillable: true, fillColor: "none", lineStyle: "solid", lineStyles: ["solid", "dashed"] }]} />);
  expect(screen.getByTestId("markup-width-pill")).toBeTruthy();
  fireEvent.click(screen.getByTestId("markup-style-pill").querySelector("button") ?? screen.getByTestId("markup-style-pill"));
  fireEvent.click(screen.getByRole("option", { name: /^Dashed/ }));
  expect(onStyle).toHaveBeenCalledWith({ lineStyle: "dashed" }, { phase: undefined, several: "box" });
  cleanup();
  render(<Strip pdf={[{ ...ink, tool: "pen", colourOnly: true }]} />);
  expect(binding.values).toMatchObject({ tool: "highlighter", showWidth: false });
  expect(screen.queryByTestId("markup-width-pill")).toBeNull();
});
