// @vitest-environment jsdom

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/live-rows", () => ({ liveClientOrNull: () => null, followWalkRows: vi.fn() }));

import { draftKey } from "./pin-draft-persistence";
import { useLiveContent } from "./use-live-content";

afterEach(cleanup);

it("shows the words another tab types in a note, and keeps them once they are sent", () => {
  const dispatch = vi.fn();
  renderHook(() =>
    useLiveContent({
      walkthroughId: "walk-1",
      nodeNotes: {},
      walkthroughNotes: null,
      nodeMedia: {},
      nodeAudio: {},
      globalMedia: [],
      pendingMediaUploads: new Map(),
      dispatch,
      enabled: true,
    }));
  const inOtherTab = (key: string, newValue: string | null) =>
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));

  inOtherTab(draftKey.drawer("walk-1"), "walk words");
  inOtherTab(draftKey.node("walk-1", "node-1", "notes"), "node words");
  inOtherTab(draftKey.node("walk-1", "node-1", "title"), "Camera 1");
  inOtherTab(draftKey.node("walk-2", "node-1", "notes"), "another walk");
  inOtherTab(`${draftKey.drawer("walk-1")}:baseVersion`, "2");
  inOtherTab(draftKey.drawer("walk-1"), null);

  expect(dispatch.mock.calls).toEqual([
    [{ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text: "walk words" }],
    [{ type: "NODE_NOTES_OPTIMISTIC", pinId: "node-1", text: "node words" }],
  ]);
});
