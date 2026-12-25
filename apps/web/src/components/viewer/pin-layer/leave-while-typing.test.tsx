// @vitest-environment jsdom
// KAL-1005: a note typed less than a second before the card closed was not
// sent, and a Tag was sent only once the cursor left its box.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { updateNodeAction, upsertNodeNotesAction } from "@/app/actions/node-actions";
import { draftKey, readDraft } from "./pin-draft-persistence";
import { PopupPillHead } from "./popup-pill-head";
import { usePopupNotes } from "./use-popup-notes";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
}));
vi.mock("./node-change-refusals", () => ({ announceNewerWork: vi.fn(), announceNodeChangeRefused: vi.fn() }));

const updateNode = vi.mocked(updateNodeAction);
const saveNote = vi.mocked(upsertNodeNotesAction);
const NOTE = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] });

let hidden = false;
function hidePage() {
  hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  hidden = false;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (hidden ? "hidden" : "visible"));
  vi.useFakeTimers();
  window.localStorage.clear();
  updateNode.mockResolvedValue({ ok: true, updatedAt: "now" });
  saveNote.mockResolvedValue({ ok: true, updatedAt: "now" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function Note({ nodeId }: { nodeId: string }) {
  const { handleNotesChange } = usePopupNotes({ walkthroughId: "w", nodeId, notes: null, dispatch: vi.fn() });
  return <button onClick={() => handleNotesChange(NOTE)}>Type</button>;
}
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const pause = () => act(async () => void (await vi.advanceTimersByTimeAsync(800)));

it("sends the note at once when the card closes, another device opens or the page hides", async () => {
  const { rerender, unmount } = render(<Note nodeId="a" />);
  fireEvent.click(screen.getByText("Type"));
  rerender(<Note nodeId="b" />);
  await settle();
  expect(saveNote).toHaveBeenLastCalledWith(expect.objectContaining({ nodeId: "a", text: NOTE }));

  fireEvent.click(screen.getByText("Type"));
  unmount();
  await settle();
  expect(saveNote).toHaveBeenLastCalledWith(expect.objectContaining({ nodeId: "b", text: NOTE }));

  render(<Note nodeId="c" />);
  fireEvent.click(screen.getByText("Type"));
  hidePage();
  await settle();
  expect(saveNote).toHaveBeenLastCalledWith(expect.objectContaining({ nodeId: "c", text: NOTE }));
  await pause();
  expect(saveNote).toHaveBeenCalledTimes(3);
});

function tagBox(title = "Node 35") {
  const view = render(
    <PopupPillHead walkthroughId="w" nodeId="n" initialTitle={title} freshFocus={false} onPlusClick={vi.fn()} dispatch={vi.fn()} />,
  );
  const input = screen.getByTestId("popup-title") as HTMLInputElement;
  act(() => input.focus());
  return { ...view, input, type: (value: string) => fireEvent.change(input, { target: { value } }) };
}
const sent = () => updateNode.mock.calls.map(([input]) => [input.expected?.title, input.title]);

it("sends the Tag on a pause, each time from the Tag it last saved", async () => {
  const { input, type } = tagBox();
  type("C-1");
  await pause();
  expect(sent()).toEqual([["Node 35", "C-1"]]);
  expect(readDraft(draftKey.node("w", "n", "title"))).toBeNull();

  type("C-1-01");
  act(() => input.blur());
  await pause();
  expect(sent()).toEqual([["Node 35", "C-1"], ["C-1", "C-1-01"]]);
  expect(input.value).toBe("C-1-01");
});

it("does not send again on blur what the pause already saved", async () => {
  const { input, type } = tagBox();
  type("C-1");
  await pause();
  act(() => input.blur());
  await pause();
  expect(sent()).toEqual([["Node 35", "C-1"]]);
});

it("sends the Tag when the page hides or the box goes with the cursor in it", async () => {
  const { type, unmount } = tagBox();
  type("C-2");
  hidePage();
  await settle();
  expect(sent()).toEqual([["Node 35", "C-2"]]);
  type("C-3");
  unmount();
  await settle();
  expect(sent()).toEqual([["Node 35", "C-2"], ["C-2", "C-3"]]);
});

it("keeps one save at a time, in order, and the newer typing on screen", async () => {
  let answer!: (value: { ok: true; updatedAt: string }) => void;
  updateNode.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  const { input, type } = tagBox();
  type("C");
  await pause();
  type("C-9");
  await pause();
  expect(sent()).toEqual([["Node 35", "C"]]);
  answer({ ok: true, updatedAt: "now" });
  await settle();
  expect(sent()).toEqual([["Node 35", "C"], ["C", "C-9"]]);
  expect(input.value).toBe("C-9");
});

it("puts the old Tag back when the edit ends where it began", async () => {
  const { input, type } = tagBox();
  type("Oops");
  await pause();
  type("Node 35");
  act(() => input.blur());
  await pause();
  expect(sent()).toEqual([["Node 35", "Oops"], ["Oops", "Node 35"]]);
});

it("goes on from its own Tag when a save landed and only the answer was lost", async () => {
  const { input, type } = tagBox();
  updateNode.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  type("C-1");
  await pause();
  updateNode.mockResolvedValueOnce({ ok: false, reason: "changed", renamedTo: "C-1" });
  type("C-1-01");
  act(() => input.blur());
  await pause();
  expect(sent()).toEqual([["Node 35", "C-1"], ["Node 35", "C-1-01"], ["C-1", "C-1-01"]]);
  expect(input.value).toBe("C-1-01");
});

it("keeps another person's newer Tag, and shows it once the cursor leaves", async () => {
  updateNode.mockResolvedValue({ ok: false, reason: "changed", renamedTo: "Theirs" });
  const { input, type } = tagBox();
  type("Mine");
  await pause();
  type("Mine 2");
  await pause();
  expect(sent()).toEqual([["Node 35", "Mine"]]);
  expect(input.value).toBe("Mine 2");
  act(() => input.blur());
  await pause();
  expect(input.value).toBe("Theirs");
});
