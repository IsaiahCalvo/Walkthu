// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("./node-change-outbox", () => ({ saveNodeChange: save, getPendingNodeChange: () => undefined }));
vi.mock("../viewer-mode", () => ({ useIsReadonly: () => false }));

import { NodeSuiteRow } from "./node-suite-row";

const NODE = {
  id: "node-1",
  location: "Corridor",
  building: null,
  wing: null,
  floorLabel: null,
};

function input() {
  return screen.getByTestId("node-location-input") as HTMLInputElement;
}

async function typeAndLeave(value: string) {
  fireEvent.change(input(), { target: { value } });
  await act(async () => {
    fireEvent.blur(input());
  });
}

// #641: the card read its Location from the Node list, which a save doesn't
// refresh, so reopening the Node showed the old text until a reload.
describe("Node card Location after an edit and reopen", () => {
  afterEach(() => {
    cleanup();
    save.mockReset();
  });

  it("shows the saved Location when the Node is opened again", async () => {
    save.mockResolvedValue({ ok: true });
    const first = render(<NodeSuiteRow walkthroughId="w-reopen" node={NODE} />);
    await typeAndLeave("Corridor 6");
    expect(save).toHaveBeenCalledWith("w-reopen", "node-1", { location: "Corridor 6" });
    first.unmount();

    render(<NodeSuiteRow walkthroughId="w-reopen" node={NODE} />);
    expect(input().value).toBe("Corridor 6");
  });

  it("keeps the old Location when the save is refused", async () => {
    save.mockResolvedValue({ ok: false, reason: "Node not found." });
    const first = render(<NodeSuiteRow walkthroughId="w-refused" node={NODE} />);
    await typeAndLeave("Corridor 6");
    first.unmount();

    render(<NodeSuiteRow walkthroughId="w-refused" node={NODE} />);
    expect(input().value).toBe("Corridor");
  });

  it("shows what was typed when the card changes shape before the save has an answer", async () => {
    let answer = (_: unknown) => {};
    save.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const first = render(<NodeSuiteRow walkthroughId="w-waiting" node={NODE} />);
    await typeAndLeave("Corridor 6");
    first.unmount();

    render(<NodeSuiteRow walkthroughId="w-waiting" node={NODE} />);
    expect(input().value).toBe("Corridor 6");
    // A refusal puts the old words back there too.
    await act(async () => { answer({ ok: false, reason: "Node not found." }); });
    expect(input().value).toBe("Corridor");
  });

  it("shows someone else's new Location, but never over what is being typed", async () => {
    const { rerender } = render(<NodeSuiteRow walkthroughId="w-other" node={NODE} />);
    rerender(<NodeSuiteRow walkthroughId="w-other" node={{ ...NODE, location: "Lobby" }} />);
    expect(input().value).toBe("Lobby");
    fireEvent.change(input(), { target: { value: "Lobby desk" } });
    rerender(<NodeSuiteRow walkthroughId="w-other" node={{ ...NODE, location: "Stair" }} />);
    expect(input().value).toBe("Lobby desk");
  });

  it("follows the Node list once it has a newer Location", async () => {
    save.mockResolvedValue({ ok: true });
    const first = render(<NodeSuiteRow walkthroughId="w-newer" node={NODE} />);
    await typeAndLeave("Corridor 6");
    first.unmount();

    render(<NodeSuiteRow walkthroughId="w-newer" node={{ ...NODE, location: "Lobby" }} />);
    expect(input().value).toBe("Lobby");
  });
});
