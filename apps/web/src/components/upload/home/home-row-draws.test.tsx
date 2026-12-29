// @vitest-environment jsdom
// KAL-1054: with 610 documents, each press in Home drew every row anew, and
// going to Projects drew the hidden list twice over.
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HoldStill } from "@/components/hold-still";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";

const drawn = vi.hoisted(() => [] as string[]);
vi.mock("./walkthrough-card", async (importOriginal) => {
  const real = await importOriginal<typeof import("./walkthrough-card")>();
  return {
    ...real,
    WalkthroughCard: (props: Parameters<typeof real.WalkthroughCard>[0]) => {
      drawn.push(props.w.id);
      return real.WalkthroughCard(props);
    },
  };
});

const docs: Walkthrough[] = ["a", "b", "c", "d"].map((id) => ({
  id, name: `Doc ${id}`, address: null, status: "field-ready", updated_at: "2026-05-29T12:00:00Z", owner_id: "user-1",
}));

function Home() {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [section, setSection] = useState("home");
  return (
    <>
      <button onClick={() => setSection(section === "home" ? "projects" : "home")}>Switch</button>
      <span>{section}</span>
      <HoldStill hidden={section !== "home"}>
        <HomeIndex
          initialUpdatedAtReferenceTimeMs={Date.parse("2026-05-29T12:00:00Z")}
          userId="user-1"
          walkthroughs={docs}
          templates={[]}
          selectMode={false}
          selectedIds={selectedIds}
          onToggleSelect={(id) => setSelectedIds((now) => new Set(now.has(id) ? [...now].filter((one) => one !== id) : [...now, id]))}
          onOpenWalkthrough={vi.fn()}
          onEnterSelectMode={vi.fn()}
          onExitSelectMode={vi.fn()}
          onWalkthroughAction={vi.fn()}
          hasMoreWalkthroughs={false}
          isLoadingMoreWalkthroughs={false}
          loadMoreWalkthroughsError={null}
          onLoadMoreWalkthroughs={vi.fn()}
          onJumpToTemplates={vi.fn()}
          onUpload={vi.fn()}
        />
      </HoldStill>
    </>
  );
}

beforeEach(() => {
  drawn.length = 0;
});
afterEach(cleanup);

it("draws no row again when Home goes to another section and back", async () => {
  render(<Home />);
  await act(async () => {});
  expect(new Set(drawn)).toEqual(new Set(["a", "b", "c", "d"]));
  drawn.length = 0;
  fireEvent.click(screen.getByText("Switch"));
  expect(screen.getByText("projects")).toBeTruthy();
  fireEvent.click(screen.getByText("Switch"));
  await act(async () => {});
  expect(drawn).toEqual([]);
});

it("draws only the row that is picked, and the one that was", async () => {
  render(<Home />);
  await act(async () => {});
  drawn.length = 0;
  const list = document.querySelector<HTMLElement>("[data-home-list]")!;
  fireEvent.click(within(list).getAllByText("Doc b")[0].closest("button")!);
  await act(async () => {});
  // The first row was the one shown beside the list, and gives up its fill.
  expect(new Set(drawn)).toEqual(new Set(["a", "b"]));
});
