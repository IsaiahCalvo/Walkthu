// @vitest-environment jsdom
// KAL-907 round 4 (owner, Dec 16): Walkthru's Home has what Survey's has:
// a Filter between the file count and Select, Created / Last opened / Last
// edited, labels, Select mode, Download, and Survey's list sizes and Tiles.
import { useState, type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import { EditorialSidebar } from "./home-sidebar";
import { HomeSkeleton } from "./home-skeleton";
import {
  DEFAULT_HOME_COLUMNS,
  HOME_COLUMNS_KEY,
  homeLedgerColumns,
  readHomeColumns,
  resetHomeListStores,
} from "./home-columns";
import { LabelCell, LabelPopover } from "./home-label-bits";
import { labelCounts, parseLabelInput } from "./home-labels";
import { homeFilterCount, passesHomeFilter, pickRailLabel, EMPTY_HOME_FILTER } from "./home-filter-model";
import { sortHomeWalkthroughs } from "./home-sort";
import type { Walkthrough } from "./home-types";

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  remove: vi.fn(),
  saveBlob: vi.fn(),
}));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      upsert: (rows: unknown, options: unknown) => {
        mocks.upsert(rows, options);
        return Promise.resolve({ error: null });
      },
      delete: () => {
        const chain = {
          eq: (column: string, value: string) => {
            mocks.remove(column, value);
            return Object.assign(Promise.resolve({ error: null }), chain);
          },
        };
        return chain;
      },
    }),
  }),
}));
vi.mock("@/components/viewer/export-download", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveBlob: (blob: Blob, name: string) => mocks.saveBlob(blob, name),
}));

const USER = "user-1";
const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

function walkthrough(id: string, name: string, extra: Partial<Walkthrough> = {}): Walkthrough {
  return {
    id,
    name,
    address: null,
    status: "field-ready",
    updated_at: new Date(NOW - DAY / 2).toISOString(),
    created_at: new Date(NOW - 20 * DAY).toISOString(),
    owner_id: USER,
    ...extra,
  };
}

const docs = [
  walkthrough("a", "Alpha", { project: { id: "p1", name: "Tower" }, labels: ["Urgent"], opened_at: new Date(NOW - 3 * 60 * 1000).toISOString() }),
  walkthrough("b", "Bravo", { project: { id: "p2", name: "Annex" }, updated_at: new Date(NOW - 10 * DAY).toISOString() }),
  walkthrough("c", "Charlie", { labels: ["Review", "Urgent"] }),
];

type Props = ComponentProps<typeof HomeIndex>;

function Home(overrides: Partial<Props> = {}) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  return (
    <HomeIndex
      initialUpdatedAtReferenceTimeMs={NOW}
      userId={USER}
      walkthroughs={docs}
      templates={[]}
      selectMode={selectMode}
      selectedIds={selectedIds}
      onToggleSelect={(id) => setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      })}
      onOpenWalkthrough={vi.fn()}
      onEnterSelectMode={() => setSelectMode(true)}
      onExitSelectMode={() => { setSelectMode(false); setSelectedIds(new Set()); }}
      onWalkthroughAction={vi.fn()}
      hasMoreWalkthroughs={false}
      isLoadingMoreWalkthroughs={false}
      loadMoreWalkthroughsError={null}
      onLoadMoreWalkthroughs={vi.fn()}
      onJumpToTemplates={vi.fn()}
      onUpload={vi.fn()}
      {...overrides}
    />
  );
}

const listed = () => Array.from(document.querySelectorAll("[data-walkthrough-card]")).map((row) => row.getAttribute("data-walkthrough-card"));
const count = () => screen.getByTestId("home-walkthrough-count").textContent;

beforeEach(() => {
  window.localStorage.clear();
  resetHomeListStores();
  mocks.upsert.mockReset();
  mocks.remove.mockReset();
  mocks.saveBlob.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  resetHomeListStores();
});

describe("the count row: N files, Filter, Select on one line", () => {
  it("says files, then the Filter, then Select, each centred in the 22px band", () => {
    render(<Home />);
    expect(count()).toBe("3 files");
    const row = screen.getByTestId("home-count-row");
    for (const name of ["flex", "items-center", "h-[22px]"]) expect(row.classList).toContain(name);
    const filter = screen.getByTestId("home-filter-button");
    const select = screen.getByTestId("select-mode-toggle");
    // In this order, the buttons in their own centred group, Survey's 10px
    // apart (KAL-907 round 5); Select sits in its own row with the actions.
    expect(row.firstElementChild).toBe(screen.getByTestId("home-walkthrough-count"));
    const group = filter.parentElement!;
    expect(group.getAttribute("data-home-count-buttons")).toBe("");
    expect(group.className).toContain("items-center");
    expect(group.className).toContain("gap-2.5");
    expect(group.firstElementChild).toBe(filter);
    expect(select.parentElement!.getAttribute("data-home-select-row")).toBe("");
    // The same 24px icon box for both: Filter's 14px glyph in --text-3,
    // Select's 16px in --text-2 (Survey's).
    for (const button of [filter, select]) {
      expect(button.className).toContain("h-6");
      expect(button.className).toContain("items-center");
      expect(button.className).toContain("home-count-btn");
    }
    // Survey round 5 S4: Filter's glyph is 16px, the same as Select's.
    expect(filter.className).toContain("[&>svg]:h-4");
    expect(select.className).toContain("[&>svg]:h-4");
  });

  it("says one file in the singular", () => {
    render(<Home walkthroughs={[docs[0]]} />);
    expect(count()).toBe("1 file");
  });
});

describe("Filter", () => {
  it("opens a labelled 300px popover with Show, Project, Labels, Edited and Columns", () => {
    render(<Home />);
    fireEvent.click(screen.getByTestId("home-filter-button"));
    const pop = screen.getByRole("dialog", { name: "Filter documents" });
    expect(pop.className).toContain("home-popover");
    const sections = Array.from(pop.querySelectorAll("[data-filter-section]")).map((section) => section.getAttribute("data-filter-section"));
    expect(sections).toEqual(["show", "project", "labels", "edited", "columns"]);
    // Each heading has a plain-words line under it.
    for (const section of pop.querySelectorAll("[data-filter-section]")) {
      expect(section.querySelector(".home-filter__heading")?.textContent).toBeTruthy();
      expect(section.querySelector(".home-filter__explainer")?.textContent).toBeTruthy();
    }
    // No Sheet or Status: Walkthru has neither.
    expect(pop.textContent).not.toMatch(/Sheet|Status|Review status/);
    expect(within(pop).getByRole("checkbox", { name: "Not in a project" })).toBeTruthy();
    expect(within(pop).getByRole("button", { name: "Clear filters" })).toHaveProperty("disabled", true);
  });

  it("narrows by project, label and edited, counts what is on, and clears", () => {
    render(<Home />);
    fireEvent.click(screen.getByTestId("home-filter-button"));
    const pop = screen.getByRole("dialog", { name: "Filter documents" });
    fireEvent.click(within(pop).getByRole("checkbox", { name: "Tower" }));
    expect(listed()).toEqual(["a"]);
    expect(count()).toBe("1 file");
    expect(screen.getByTestId("home-filter-count").textContent).toBe("1");
    expect(screen.getByTestId("home-filter-button").getAttribute("data-active")).toBe("true");

    fireEvent.click(within(pop).getByRole("checkbox", { name: "Tower" }));
    fireEvent.click(within(pop).getByRole("button", { name: "Review" }));
    expect(listed()).toEqual(["c"]);

    fireEvent.click(within(pop).getByRole("button", { name: "Review" }));
    fireEvent.click(within(pop).getByRole("radio", { name: "Last 7 days" }));
    expect(listed().sort()).toEqual(["a", "c"]);

    fireEvent.click(within(pop).getByRole("button", { name: "Clear filters" }));
    expect(listed().sort()).toEqual(["a", "b", "c"]);
    expect(screen.queryByTestId("home-filter-count")).toBeNull();
  });

  it("closes on Escape and gives focus back to the Filter button", async () => {
    render(<Home />);
    const button = screen.getByTestId("home-filter-button");
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Filter documents" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Filter documents" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("closes on a press outside it", () => {
    render(<Home />);
    fireEvent.click(screen.getByTestId("home-filter-button"));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog", { name: "Filter documents" })).toBeNull();
  });

  it("keeps the model's rules: any of the projects or labels, edited since", () => {
    const filter = { ...EMPTY_HOME_FILTER, projects: ["__none__"], labels: ["urgent"], edited: "7d" as const };
    expect(homeFilterCount(filter, "shared-by-me")).toBe(4);
    expect(passesHomeFilter(docs[2], filter, ["Urgent"], NOW)).toBe(true);
    expect(passesHomeFilter(docs[0], filter, ["Urgent"], NOW)).toBe(false);
    expect(pickRailLabel(EMPTY_HOME_FILTER, "Urgent").labels).toEqual(["Urgent"]);
    expect(pickRailLabel({ ...EMPTY_HOME_FILTER, labels: ["Urgent"] }, "urgent").labels).toEqual([]);
  });
});

describe("Columns: Created, Last opened, Last edited, saved per device", () => {
  it("defaults to File, Project, Last opened, Last edited, Size and Labels, under kalvoe.home.columns", () => {
    expect(HOME_COLUMNS_KEY).toBe("kalvoe.home.columns");
    expect(DEFAULT_HOME_COLUMNS).toEqual(["file", "project", "opened", "edited", "size", "labels"]);
    expect(readHomeColumns()).toEqual([...DEFAULT_HOME_COLUMNS]);
    window.localStorage.setItem(HOME_COLUMNS_KEY, JSON.stringify(["created", "bogus"]));
    // File always shows; a key it doesn't know is dropped.
    expect(readHomeColumns()).toEqual(["file", "created"]);
  });

  it("shows Created when it is ticked, and saves the pick", () => {
    render(<Home />);
    const head = screen.getByTestId("home-ledger-head");
    expect(head.querySelector("[data-home-col='created']")).toBeNull();
    fireEvent.click(screen.getByTestId("home-filter-button"));
    const pop = screen.getByRole("dialog", { name: "Filter documents" });
    expect(within(pop).getByRole("checkbox", { name: /^File/ })).toHaveProperty("disabled", true);
    fireEvent.click(within(pop).getByRole("checkbox", { name: /^Created/ }));
    expect(screen.getByTestId("home-ledger-head").querySelector("[data-home-col='created']")).not.toBeNull();
    expect(JSON.parse(window.localStorage.getItem(HOME_COLUMNS_KEY)!)).toContain("created");
    // Each row has the cell.
    expect(document.querySelectorAll("[data-ledger-cell='created']")).toHaveLength(3);
  });

  it("fills Last opened and Created as Survey does, and sorts by them, never-opened last", () => {
    render(<Home />);
    const opened = (id: string) => document.querySelector(`[data-walkthrough-card='${id}'] [data-ledger-cell='opened']`)!;
    expect(opened("a").textContent).toBe("3 mins ago");
    expect(opened("b").textContent).toBe("—");
    fireEvent.click(screen.getByRole("button", { name: "Sort by Last opened" }));
    expect(listed()[0]).toBe("a");
    fireEvent.click(screen.getByRole("button", { name: "Sort by Last opened" }));
    expect(listed()[0]).toBe("a");
    const sorted = sortHomeWalkthroughs(docs, { key: "created", dir: "asc" }).map(({ id }) => id);
    expect(sorted).toEqual(["a", "b", "c"]);
  });

  it("drops columns in Survey's order as the list narrows", () => {
    const wide = homeLedgerColumns({ width: 2000, shown: [...DEFAULT_HOME_COLUMNS, "created"] });
    expect(wide.keys).toEqual(["project", "opened", "created", "edited", "size", "labels"]);
    const narrow = homeLedgerColumns({ width: 620, shown: [...DEFAULT_HOME_COLUMNS, "created"] });
    expect(narrow.keys).not.toContain("size");
    expect(narrow.keys).not.toContain("created");
    expect(narrow.template.startsWith("32px 54px minmax(160px, 2fr)")).toBe(true);
    expect(narrow.template.endsWith("36px")).toBe(true);
    // Narrower than File alone needs: the name gives way, never the ⋯ button.
    const tiny = homeLedgerColumns({ width: 174, shown: DEFAULT_HOME_COLUMNS });
    expect(tiny.template).toBe("32px 54px minmax(0, 2fr) 36px");
  });

  it("puts Last edited, Created, Last opened and Labels in the Preview", () => {
    render(<Home />);
    const facts = screen.getByTestId("walkthrough-preview-facts");
    expect(Array.from(facts.querySelectorAll("dt")).map((dt) => dt.textContent)).toEqual(["Last edited", "Created", "Last opened", "Labels"]);
  });
});

describe("labels, as Survey's", () => {
  it("shows chips in the row, opens the popover, and adds and removes a label", async () => {
    render(<Home />);
    const cell = (id: string) => document.querySelector(`[data-home-card='${id}'] [data-home-tag-cell]`) as HTMLElement;
    expect(cell("c").textContent).toBe("ReviewUrgent");
    expect(cell("b").textContent).toBe("Add label");
    fireEvent.click(cell("b"));
    const pop = screen.getByRole("dialog", { name: "Labels for Bravo" });
    const field = within(pop).getByRole("textbox", { name: "New labels" });
    expect(field.getAttribute("placeholder")).toBe("Separate labels with commas");
    fireEvent.change(field, { target: { value: "Site, site , Phase 2" } });
    fireEvent.submit(field.closest("form")!);
    expect(cell("b").textContent).toBe("Phase 2Site");
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalled());
    expect(mocks.upsert.mock.calls[0][0]).toEqual([
      { walkthrough_id: "b", label: "Site" },
      { walkthrough_id: "b", label: "Phase 2" },
    ]);
    // A chip in the popover takes a label off again.
    fireEvent.click(within(pop).getByRole("button", { name: "Site" }));
    expect(cell("b").textContent).toBe("Phase 2");
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith("label", "Site"));
  });

  it("searches labels as well as names", () => {
    render(<Home />);
    fireEvent.change(screen.getByPlaceholderText("Search documents"), { target: { value: "review" } });
    expect(listed()).toEqual(["c"]);
  });

  it("parses and counts labels as Survey does", () => {
    expect(parseLabelInput(" A,a, b ,, " + "x".repeat(50))).toEqual(["A", "b", "x".repeat(40)]);
    const byDoc = new Map([["a", ["Urgent"]], ["c", ["Review", "urgent"]]]);
    expect(labelCounts(byDoc, ["a", "c"])).toEqual([{ label: "Review", count: 1 }, { label: "Urgent", count: 2 }]);
  });

  it("lists the labels under Documents in the rail, with counts, and picks one", () => {
    const onPick = vi.fn();
    render(
      <EditorialSidebar
        section="home"
        onChange={vi.fn()}
        walkthroughCount={3}
        documentsNav={{
          view: "all",
          counts: { all: 3, "shared-by-me": 0, "shared-with-me": 0 },
          onView: vi.fn(),
          labels: { rows: [{ label: "Review", count: 1 }, { label: "Urgent", count: 2 }], picked: "Urgent", onPick },
        }}
      />,
    );
    // A picked label opens the fold by itself.
    const group = screen.getByRole("button", { name: "Labels" });
    expect(group.getAttribute("aria-expanded")).toBe("true");
    const urgent = document.querySelector("[data-home-label='Urgent']")!;
    expect(urgent.getAttribute("aria-current")).toBe("true");
    expect(urgent.textContent).toBe("Urgent2");
    // All files isn't also marked: one highlight at a time.
    expect(document.querySelector("[data-home-view='all']")!.getAttribute("aria-current")).toBeNull();
    fireEvent.click(document.querySelector("[data-home-label='Review']")!);
    expect(onPick).toHaveBeenCalledWith("Review");
  });

  it("keeps the spelling a label already has, and stops one at 40 letters while it is typed", () => {
    const onAdd = vi.fn();
    render(<LabelPopover anchor={{ top: 0, left: 0, right: 0, bottom: 0 }} docs={[{ id: "a", name: "A" }]} labelsByDoc={new Map([["b", ["Electrical"]]])} onAdd={onAdd} onRemove={vi.fn()} onClose={vi.fn()} />);
    const field = screen.getByLabelText("New labels") as HTMLInputElement;
    fireEvent.change(field, { target: { value: `electrical, ${"x".repeat(50)}, Low voltage` } });
    expect(field.value).toBe(`electrical, ${"x".repeat(40)}, Low voltage`);
    fireEvent.submit(field.closest("form")!);
    expect(onAdd).toHaveBeenCalledWith(["a"], ["Electrical", "x".repeat(40), "Low voltage"]);
  });

  it("gives a chip's words a box of their own, so a long one ends in dots", () => {
    const { container } = render(<LabelCell labels={["Electrical", "Low voltage", "Doors"]} onOpen={vi.fn()} />);
    expect([...container.querySelectorAll(".home-tag-chip > .home-tag-chip__text")].map((item) => item.textContent)).toEqual(["Electrical", "Low voltage"]);
  });

  it("says No labels yet when there are none", () => {
    render(
      <EditorialSidebar
        section="home"
        onChange={vi.fn()}
        walkthroughCount={0}
        documentsNav={{
          view: "shared-by-me",
          counts: { all: 0, "shared-by-me": 0, "shared-with-me": 0 },
          onView: vi.fn(),
          labels: { rows: [], picked: null, onPick: vi.fn() },
        }}
      />,
    );
    expect(screen.getByTestId("home-nav-labels-empty").textContent).toBe("No labels yet");
  });
});

describe("Select mode", () => {
  it("adds the check column, picks all from the head, ranges with Shift, and Escape only lets go of the picks", () => {
    render(<Home />);
    fireEvent.click(screen.getByTestId("select-mode-toggle"));
    expect(screen.getByTestId("select-all-box")).toBeTruthy();
    fireEvent.click(screen.getByTestId("select-all-box"));
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 selected");
    fireEvent.click(screen.getByTestId("select-all-box"));
    const row = (id: string) => document.querySelector(`[data-walkthrough-card='${id}']`) as HTMLElement;
    const first = listed()[0]!;
    const last = listed()[2]!;
    fireEvent.click(row(first));
    fireEvent.click(row(last), { shiftKey: true });
    expect(count()).toBe("3 selected");
    // The bar's actions, Survey's order on the count row: Duplicate, Move,
    // Copy, Share, Delete; Download, Add labels… and Export list (CSV) in its More menu.
    const bar = screen.getByTestId("select-mode-bar");
    expect(bar.closest("[data-home-count-row], [data-testid='home-count-row']")).not.toBeNull();
    const actions = Array.from(bar.querySelectorAll("[data-select-action]")).map((button) => button.getAttribute("data-select-action"));
    expect(actions).toEqual(["duplicate", "move", "copy", "share", "delete"]);
    fireEvent.click(screen.getByTestId("select-action-more"));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Export originals", "Add labels…", "Export list (CSV)"]);
    fireEvent.keyDown(screen.getByRole("menu", { name: "More actions" }), { key: "Escape" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("select-mode-bar")).toBeTruthy();
    expect(count()).toBe("0 selected");
    fireEvent.click(screen.getByTestId("select-mode-toggle"));
    expect(count()).toBe("3 files");
  });

  it("opens the label popover for every pick from the bar", () => {
    render(<Home />);
    fireEvent.click(screen.getByTestId("select-mode-toggle"));
    fireEvent.click(screen.getByTestId("select-all-box"));
    fireEvent.click(screen.getByTestId("select-action-more"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Add labels…" }));
    expect(screen.getByRole("dialog", { name: "Labels for 3 documents" })).toBeTruthy();
  });
});

describe("Download", () => {
  function stubFetch() {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response("%PDF-", {
      status: 200,
      headers: { "content-disposition": "attachment; filename=\"Alpha.pdf\"" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("downloads the plan file from the row menu", async () => {
    const fetchMock = stubFetch();
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "More actions for Alpha" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export original" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(mocks.saveBlob).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/walkthroughs/a/download");
    expect(mocks.saveBlob.mock.calls[0][1]).toBe("Alpha.pdf");
  });

  it("downloads from the Preview's footer, the 28px square after Share", async () => {
    const fetchMock = stubFetch();
    render(<Home />);
    const footer = screen.getByTestId("walkthrough-preview-footer");
    const buttons = within(footer).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent);
    expect(buttons).toEqual(["Open file", "Invite people or copy link", "Export original"]);
    const download = screen.getByTestId("walkthrough-preview-download");
    expect(download.className).toContain("w-7");
    await act(async () => { fireEvent.click(download); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("downloads every pick one after another from the bulk bar", async () => {
    const fetchMock = stubFetch();
    render(<Home />);
    fireEvent.click(screen.getByTestId("select-mode-toggle"));
    fireEvent.click(screen.getByTestId("select-all-box"));
    fireEvent.click(screen.getByTestId("select-action-more"));
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Export originals" })); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
      "/api/walkthroughs/a/download",
      "/api/walkthroughs/b/download",
      "/api/walkthroughs/c/download",
    ]);
  });
});

describe("views: Tiles, Compact, Medium and Large list", () => {
  it("offers Survey's four views in the head's last cell and keeps the pick", () => {
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: "List view" }));
    const menu = screen.getByRole("menu", { name: "List view" });
    // Survey's radio rows: the current one checked.
    expect(within(menu).getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Large list", "Medium list", "Compact list", "Tiles"]);
    expect(within(menu).getByRole("menuitemradio", { name: "Medium list" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Tiles" }));
    expect(document.querySelector("[data-home-tiles]")).not.toBeNull();
    expect(document.querySelectorAll("[data-home-tile]")).toHaveLength(3);
    expect(JSON.parse(window.localStorage.getItem("walkthru.home.listView")!)).toEqual({ density: "tiles" });
    // Tiles head names the sorts.
    expect(screen.getByTestId("home-ledger-head").textContent).toMatch(/^Sort by/);
  });

  it("sizes each list's rows as Survey's: compact 6px, medium 12px, large 18px", () => {
    for (const [density, pad] of [["compact", "6px"], ["medium", "12px"], ["large", "18px"]] as const) {
      window.localStorage.setItem("walkthru.home.listView", JSON.stringify({ density }));
      resetHomeListStores();
      const view = render(<Home />);
      const file = document.querySelector("[data-walkthrough-card='a'] [data-ledger-cell='file']") as HTMLElement;
      expect(file.style.paddingTop).toBe(pad);
      expect(document.querySelector("[data-home-card='a'][data-home-row]")!.getAttribute("data-density")).toBe(density);
      view.unmount();
    }
  });

  it("turns Walkthru's old saved grid into Tiles", () => {
    window.localStorage.setItem("walkthrough.homeLayout", "grid");
    resetHomeListStores();
    render(<Home />);
    expect(document.querySelector("[data-home-tiles]")).not.toBeNull();
  });
});

describe("loading skeleton follows the new pieces", () => {
  it("holds Filter and Select's boxes, the label column and the saved view", () => {
    const view = render(<HomeSkeleton />);
    const buttons = screen.getByTestId("home-skeleton-count-buttons");
    expect(buttons.children).toHaveLength(2);
    for (const box of buttons.children) expect(box.className).toContain("h-6");
    const head = screen.getByTestId("home-skeleton-head");
    expect(head.style.gridTemplateColumns).toBe(homeLedgerColumns({ shown: DEFAULT_HOME_COLUMNS }).template);
    expect(screen.getByTestId("home-skeleton-preview-facts").children).toHaveLength(4);
    view.unmount();
    window.localStorage.setItem("walkthru.home.listView", JSON.stringify({ density: "tiles" }));
    resetHomeListStores();
    render(<HomeSkeleton />);
    expect(screen.getByTestId("home-skeleton-tiles")).toBeTruthy();
  });
});
