// @vitest-environment jsdom

import { createRef, type Dispatch } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  updateNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
}));
vi.mock("@/app/actions/node-actions", () => ({
  createNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
  upsertWalkthroughNotesAction: vi.fn(),
  ...actions,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/walkthroughs/w1",
  useSearchParams: () => new URLSearchParams(),
}));

import { confirmPlacedNode } from "./confirm-placed-node";
import { PinLayer } from "./pin-layer";
import type { PinLayerAction } from "./pin-state";
import { queueNodeChange } from "./node-change-outbox";
import { TYPING_PAUSE_MS } from "./typed-saves";

const dispatchRef = createRef<Dispatch<PinLayerAction>>() as { current: Dispatch<PinLayerAction> | null };
const send = (action: PinLayerAction) => act(() => dispatchRef.current!(action));

function saved(id: string, title: string) {
  return {
    id,
    title,
    pageIndex: 0,
    xPct: 0.5,
    yPct: 0.5,
    floorId: "f1",
    walkthroughId: "w1",
    nodeTypeId: null,
    updatedAt: "2026-12-24T10:00:00Z",
    createdDuringRecordingId: null,
  };
}

/** A Node dropped on the plan, its card open, its save still on the way. */
function drop(tempId: string, title: string) {
  render(
    <>
      <div data-page-key="f1:0" />
      <PinLayer
        walkthroughId="w1"
        floors={[{ id: "f1" }] as never}
        nodes={[]}
        nodeTypes={[{ id: "cam", name: "Camera", template_id: "t1", walkthrough_id: null }] as never}
        pageCount={{ f1: 1 }}
        activeTool="select"
        dispatchRef={dispatchRef}
      />
    </>,
  );
  send({
    type: "OPTIMISTIC_NODE_ADDED",
    node: {
      id: tempId, floor_id: "f1", title, nodeTypeId: null, pageIndex: 0, xPct: 0.5, yPct: 0.5,
      updated_at: "2026-12-24T10:00:00Z", created_during_recording_id: null,
    },
  });
  send({ type: "PIN_CREATED_OPEN_POPUP", nodeId: tempId });
}

const land = (tempId: string, id: string, title: string) =>
  act(async () => {
    confirmPlacedNode({ dispatch: dispatchRef.current!, walkthroughId: "w1", tempId, node: saved(id, title) });
  });

const tag = () => screen.getByTestId("popup-title") as HTMLInputElement;

beforeEach(() => {
  localStorage.clear();
  actions.updateNodeAction.mockReset().mockResolvedValue({ ok: true, updatedAt: "2026-12-24T10:00:01Z" });
  actions.upsertNodeNotesAction.mockReset().mockResolvedValue({ ok: true, version: 1, updatedAt: "x" });
});
afterEach(cleanup);

describe("a new Node whose save lands while its card is being filled in", () => {
  it("keeps the card, the cursor and the Tag being typed, and saves the whole Tag", async () => {
    drop("optimistic-a", "Node 5");
    const input = tag();
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "CAM-LIB" } });

    await land("optimistic-a", "real-a", "Node 11");

    expect(tag()).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("CAM-LIB");

    fireEvent.change(input, { target: { value: "CAM-LIBRARY" } });
    await act(async () => { fireEvent.blur(input); });

    // Compared with the name the server gave it, not the one it waited under.
    await waitFor(() => expect(actions.updateNodeAction).toHaveBeenCalledWith({
      nodeId: "real-a", title: "CAM-LIBRARY", expected: { title: "Node 11" },
    }));
    expect(screen.getByRole("button", { name: "Node CAM-LIBRARY" })).toBeTruthy();

    // KAL-1005: the save that waited under the stand-in id sent "CAM-LIB" later.
    await act(() => new Promise((resolve) => setTimeout(resolve, TYPING_PAUSE_MS + 100)));
    expect(actions.updateNodeAction).toHaveBeenCalledTimes(1);
  });

  it("keeps the cursor in the Tag when it is cleared to type a new one, and when the card grows", async () => {
    drop("optimistic-t", "Node 5");
    const input = tag();
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "" } });
    expect(tag()).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(screen.getByTestId("node-type-select")).toBeTruthy();

    fireEvent.change(input, { target: { value: "C" } });
    // The notes open under the header: the same header, not a new one.
    fireEvent.click(screen.getByRole("button", { name: /notes/i }));
    expect(tag()).toBe(input);
    expect(input.value).toBe("C");
  });

  it("shows the saved name, selected, when nothing was typed yet", async () => {
    drop("optimistic-b", "Node 5");
    const input = tag();
    act(() => { input.focus(); input.select(); });

    await land("optimistic-b", "real-b", "Node 11");

    expect(tag()).toBe(input);
    expect(input.value).toBe("Node 11");
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 7]);
    await act(async () => { fireEvent.blur(input); });
    expect(actions.updateNodeAction).not.toHaveBeenCalled();
  });

  it("takes a Location and a Category before the save lands, and sends them after it", async () => {
    drop("optimistic-c", "Node 5");
    const place = screen.getByTestId("node-location-input") as HTMLInputElement;
    const category = screen.getByTestId("node-type-select") as HTMLButtonElement;
    expect(place.disabled).toBe(false);
    expect(category.disabled).toBe(false);
    fireEvent.change(place, { target: { value: "Library" } });
    await act(async () => { fireEvent.blur(place); });
    await act(async () => { fireEvent.click(category); });
    await act(async () => { fireEvent.click(document.querySelectorAll(".value-select-menu [role=option]")[1]!); });

    await land("optimistic-c", "real-c", "Node 5");

    await waitFor(() => expect(actions.updateNodeAction).toHaveBeenCalledWith(expect.objectContaining({
      nodeId: "real-c", location: "Library", nodeTypeId: "cam",
    })));
    expect((screen.getByTestId("node-location-input") as HTMLInputElement).value).toBe("Library");
    // Closed and opened again under its saved id.
    send({ type: "POPUPS_ALL_CLOSED" });
    send({ type: "POPUP_OPENED", pinId: "real-c" });
    expect((screen.getByTestId("node-location-input") as HTMLInputElement).value).toBe("Library");
  });

  it("shows a Location that still waits on this device after a reload", () => {
    queueNodeChange("w1", "optimistic-d", { fields: { location: "Gym" } });
    drop("optimistic-d", "Node 5");
    expect((screen.getByTestId("node-location-input") as HTMLInputElement).value).toBe("Gym");
  });

  it("sends a note typed before the save under the saved id", async () => {
    drop("optimistic-e", "Node 5");
    const text = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "high" }] }] });
    localStorage.setItem("walkthrough:w1:node:optimistic-e:notes", text);
    await land("optimistic-e", "real-e", "Node 5");
    await waitFor(() => expect(actions.upsertNodeNotesAction).toHaveBeenCalledWith({ nodeId: "real-e", text }));
    expect(localStorage.getItem("walkthrough:w1:node:optimistic-e:notes")).toBeNull();
  });
});
