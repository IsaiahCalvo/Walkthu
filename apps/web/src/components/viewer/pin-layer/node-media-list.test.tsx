// @vitest-environment jsdom
// KAL-1005: the Media panel said there were no photos though the Nodes held some.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MediaRecord, NodeRecord } from "@/lib/walkthroughs";
import { GlobalWorkspaceMediaTab } from "./global-workspace-media-tab";

afterEach(cleanup);

const node = (id: string, title: string) => ({ id, title, floor_id: "f1", pageIndex: 0, xPct: 0.5, yPct: 0.5 }) as NodeRecord;
const media = (id: string, node_id: string, kind: "photo" | "video"): MediaRecord =>
  ({ id, node_id, kind, captured_at_ms: 0, storage_path: id, signedUrl: `https://media.test/${id}` });

it("shows each Node's photos and videos with its name, and a press goes to the Node", () => {
  const onShowNode = vi.fn();
  const door = node("n2", "Door 2");
  render(
    <GlobalWorkspaceMediaTab
      walkthroughId="w1"
      globalMedia={[]}
      onNodes={{
        nodes: [node("n10", "Door 10"), door, node("n3", "Door 3")],
        nodeMedia: { n10: [media("a", "n10", "video")], n2: [media("b", "n2", "photo"), media("c", "n2", "photo")] },
        onShowNode,
      }}
    />,
  );
  expect(screen.queryByText(/No photos or videos/)).toBeNull();
  const shots = screen.getAllByRole("button", { name: /Go to it on the plan/ });
  expect(shots.map((shot) => shot.textContent)).toEqual(["Door 2", "Door 2", "Door 10"]);
  fireEvent.click(shots[1]!);
  expect(onShowNode).toHaveBeenCalledWith(door);
});

it("still says so when there is nothing at all", () => {
  render(
    <GlobalWorkspaceMediaTab walkthroughId="w1" globalMedia={[]} onNodes={{ nodes: [node("n1", "Door 1")], nodeMedia: {}, onShowNode: vi.fn() }} />,
  );
  expect(screen.getByText(/No photos or videos/)).toBeTruthy();
});
