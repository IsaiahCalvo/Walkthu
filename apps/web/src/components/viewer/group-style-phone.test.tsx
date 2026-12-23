// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { useGroupSheetBinding } from "./group-style-row";
import { PhoneToolStrip } from "./phone-tool-strip";
import type { ToolSheetBinding } from "./phone-tool-sheet";
import { groupStyle } from "./selection/group-style";

const shape = (kind: string, patch: Partial<AnnotationStroke> = {}, extra: object = {}) => ({
  kind: "pen" as const,
  stroke: { color: "#ff0000", widthPx: 4, opacity: 1, points: [], shape: { kind, ...extra }, ...patch } as AnnotationStroke,
});

let binding: ToolSheetBinding;
const onStyle = vi.fn();
function Strip({ marks }: { marks: ReturnType<typeof shape>[] }) {
  binding = useGroupSheetBinding(groupStyle(marks), onStyle)!;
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

it("offers line ends only when every mark has them", () => {
  render(<Strip marks={[shape("line"), shape("arrow", {}, { arrowheadStyle: "open" })]} />);
  expect(binding.values).toMatchObject({ endArrowhead: "none", measure: false });
  cleanup();
  render(<Strip marks={[shape("line"), shape("rect")]} />);
  expect(binding.values.endArrowhead).toBeUndefined();
});
