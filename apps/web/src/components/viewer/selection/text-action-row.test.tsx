// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { textHighlightStroke } from "@/lib/text-markup";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { redactionRequests } from "../insert-tools/insert-requests";
import { DEFAULT_STROKE_STYLE_STATE } from "../stroke-layer/stroke-style-store";
import { TextWordTools } from "./text-action-row";
import { setTextMarkRowSlot } from "./text-mark-focus";

const FLOOR = "00000000-0000-4000-8000-000000000001";
const picked = {
  id: "mark-1",
  walkthrough_id: "walk",
  floor_id: FLOOR,
  pageIndex: 0,
  kind: "highlighter",
  stroke: textHighlightStroke({ text: "Room 201", rects: [{ left: 0.1, top: 0.1, right: 0.3, bottom: 0.12 }] }, "#f5c229"),
} as unknown as AnnotationRecord;
const calls = { onMark: vi.fn(), onRemove: vi.fn(), onLink: vi.fn(), onPick: vi.fn() };

beforeEach(() => {
  const slot = document.body.appendChild(document.createElement("div"));
  act(() => setTextMarkRowSlot(slot));
});
afterEach(() => {
  cleanup();
  act(() => setTextMarkRowSlot(null));
  document.body.innerHTML = "";
  for (const call of Object.values(calls)) call.mockReset();
});

const mount = (mark: AnnotationRecord | null = picked) =>
  render(
    <TextWordTools
      walkthroughId="walk"
      words={false}
      dragging={false}
      picked={mark}
      paints={DEFAULT_STROKE_STYLE_STATE.textMarks}
      marksOn={(kind) => (mark && kind === "highlight" ? [mark] : [])}
      linkPages={{ numberOf: () => 1, placeOf: () => ({ floorId: FLOOR, pageIndex: 1 }) } as never}
      numPages={3}
      {...calls}
    />,
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("shows nothing until words or a text mark are picked", () => {
  mount(null);
  expect(screen.queryByRole("toolbar", { name: "Text annotation toolbar" })).toBeNull();
});

it("adds another mark to the words under the picked one", () => {
  mount();
  expect(screen.getByRole("button", { name: "Remove Highlight" }).getAttribute("aria-pressed")).toBe("true");
  press("Apply Underline");
  expect(calls.onMark).toHaveBeenCalledWith("underline", [
    { pageKey: `${FLOOR}:0`, text: "Room 201", rects: [{ left: 0.1, top: 0.1, right: 0.3, bottom: 0.12 }] },
  ]);
});

it("puts a hyperlink on the words, and says when the address is no good", () => {
  mount();
  press("Add Hyperlink");
  const box = screen.getByRole("textbox", { name: "Web address" });
  fireEvent.change(box, { target: { value: "javascript:alert(1)" } });
  fireEvent.submit(box);
  expect(screen.getByText("Enter a valid web or email link.")).toBeTruthy();
  expect(calls.onLink).not.toHaveBeenCalled();
  fireEvent.change(box, { target: { value: "https://example.com/a" } });
  fireEvent.submit(box);
  expect(calls.onLink.mock.calls[0]![0]).toMatchObject([
    { pageKey: `${FLOOR}:0`, stroke: { shape: { kind: "rect", fillOpacity: 0 }, link: { kind: "url", href: "https://example.com/a", style: "underline" } } },
  ]);
  expect(screen.queryByRole("textbox", { name: "Web address" })).toBeNull();
});

it("asks before it redacts, and saves nothing itself", () => {
  const send = vi.spyOn(redactionRequests, "send").mockImplementation(() => {});
  mount();
  press("Apply Redact");
  expect(send.mock.calls[0]![0]).toMatchObject({ walkthroughId: "walk", marks: [{ pageKey: `${FLOOR}:0` }] });
  expect(calls.onMark).not.toHaveBeenCalled();
  send.mockRestore();
});
