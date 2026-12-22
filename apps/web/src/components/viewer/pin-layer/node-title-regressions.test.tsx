// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useReducer } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { updateNodeAction } from "@/app/actions/node-actions";
import type { NodeRecord } from "@/lib/walkthroughs";
import { draftKey, readDraft } from "./pin-draft-persistence";
import { PinSidebar } from "./pin-sidebar";
import { PopupHeader } from "./popup-header";
import type { PinLayerAction } from "./pin-state";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true, updatedAt: "now" })),
}));
vi.mock("./deferred-tiptap-editor", () => ({ DeferredTipTapEditor: () => null }));

const WALK = "walk-undo";
const node: NodeRecord = {
  id: "node-1", floor_id: "floor-1", title: "Lobby A",
  pageIndex: 0, xPct: 0.5, yPct: 0.5, updated_at: "2026-12-01T00:00:00Z",
};

afterEach(() => {
  cleanup();
  document.getElementById("viewer-pin-sidebar-root")?.remove();
  localStorage.clear();
  vi.clearAllMocks();
});

it("updates the open Node sidebar through Undo, Redo and a later Location edit (#656)", async () => {
  const portal = document.createElement("div");
  portal.id = "viewer-pin-sidebar-root";
  document.body.append(portal);
  const dispatch = vi.fn();
  function sidebar(title: string, location?: string) {
    return <PinSidebar walkthroughId={WALK} open node={{ ...node, title, location }}
      notes={null} nodeMedia={[]} nodeAudio={[]} dispatch={dispatch} />;
  }
  const view = render(sidebar("Lobby C"));
  const input = await screen.findByTestId<HTMLInputElement>("sidebar-title");
  expect(input.value).toBe("Lobby C");
  input.focus();
  fireEvent.change(input, { target: { value: "Lobby draft" } });
  view.rerender(sidebar("Lobby draft"));
  fireEvent.change(input, { target: { value: "Lobby C" } });
  view.rerender(sidebar("Lobby C"));
  dispatch.mockClear();
  view.rerender(sidebar("Lobby A"));
  expect(input.value).toBe("Lobby A");
  await act(async () => { input.blur(); });
  expect(updateNodeAction).not.toHaveBeenCalled();
  expect(dispatch).not.toHaveBeenCalled();
  expect(readDraft(draftKey.node(WALK, node.id, "title"))).toBeNull();
  view.rerender(sidebar("Lobby C"));
  view.rerender(sidebar("Lobby C", "First floor"));
  expect(input.value).toBe("Lobby C");

  input.focus();
  fireEvent.change(input, { target: { value: "Lobby draft" } });
  view.rerender(sidebar("Lobby draft"));
  view.rerender(sidebar("Lobby A"));
  expect(input.value).toBe("Lobby draft");
  dispatch.mockClear();
  await act(async () => { input.blur(); });
  expect(updateNodeAction).toHaveBeenCalledExactlyOnceWith({ nodeId: node.id, title: "Lobby draft", expected: { title: "Lobby C" } });
  expect(dispatch).toHaveBeenLastCalledWith({
    type: "NODE_TITLE_OPTIMISTIC", pinId: node.id, title: "Lobby draft",
  });
});

it("shows external title changes in an open pop-up (#656)", () => {
  const dispatch = vi.fn();
  const header = (initialTitle: string) => <PopupHeader
    walkthroughId={WALK} nodeId={node.id} initialTitle={initialTitle}
    freshFocus={false} dispatch={dispatch} />;
  const view = render(header("Lobby C"));
  view.rerender(header("Lobby A"));
  expect(screen.getByTestId<HTMLInputElement>("popup-title").value).toBe("Lobby A");
});

it("limits the Node tag and saves the part that fits when Enter is pressed (#654)", async () => {
  function Harness() {
    const [title, dispatch] = useReducer((current: string, action: PinLayerAction) =>
      action.type === "NODE_TITLE_OPTIMISTIC" ? action.title : current, node.title);
    return <PopupHeader walkthroughId={WALK} nodeId={node.id}
      initialTitle={title} freshFocus={false} dispatch={dispatch} />;
  }
  render(<Harness />);
  const input = screen.getByTestId<HTMLInputElement>("popup-title");
  expect(input.maxLength).toBe(200);
  const title = 'Lobby "&" <door> ' + "A".repeat(193);
  input.focus();
  fireEvent.change(input, { target: { value: title } });
  expect(input.value).toBe(title.slice(0, 200));
  expect(screen.getByRole("status").textContent).toBe("200/200");
  await act(async () => { fireEvent.keyDown(input, { key: "Enter" }); });
  expect(updateNodeAction).toHaveBeenCalledExactlyOnceWith({ nodeId: node.id, title: title.slice(0, 200), expected: { title: node.title } });
});
