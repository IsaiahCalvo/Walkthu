// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

const announce = vi.hoisted(() => vi.fn());
vi.mock("./node-change-refusals", () => ({ announceNodeChangeRefused: announce }));

import { NODE_NOT_FOUND_REASON } from "@/lib/node-change-conflict";
import { applyNoteSaveResult } from "./note-conflict-store";
import { readDraft, writeDraft } from "./pin-draft-persistence";

const refused = (nodeId: string) => {
  const key = `walkthrough:w1:node:${nodeId}:notes`;
  writeDraft(key, "typed");
  applyNoteSaveResult({ key, sentText: "typed", sentExpectedVersion: undefined, result: { ok: false, reason: NODE_NOT_FOUND_REASON } });
  return readDraft(key);
};

it("keeps a Node that still waits to be saved, with its note, and only reports a deleted one", () => {
  expect(refused("optimistic-1")).toBe("typed");
  expect(announce).not.toHaveBeenCalled();
  refused("7d0c5b1e-0000-4000-8000-000000000001");
  expect(announce).toHaveBeenCalledOnce();
});
