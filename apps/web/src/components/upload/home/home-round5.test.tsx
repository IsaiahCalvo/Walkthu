// @vitest-environment jsdom
// KAL-907 round 5: Walkthru's Home made like Survey's, value for value, on
// a desktop and on a phone. Survey is the standard.
import { useState, type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubPhoneMedia } from "@/test/phone-media";
import { HomeIndex } from "./home-index";
import { EditorialSidebar } from "./home-sidebar";
import type { HomeSection, Walkthrough } from "./home-types";
import { splitFileNameMiddle } from "./file-name-display";
import { HOME_SORTS, sortHomeWalkthroughs } from "./home-sort";
import { offersDesktopApp } from "@/lib/desktop/desktop-app";
import { phoneSectionTitle } from "./phone-section-menu";
import { HomeIcon } from "./home-icons";
import { accountMenuFooterLine } from "./account-menu-footer";

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const USER = { id: "u1", email: "ada@example.com", displayName: "Ada", accountPlan: "free" } as never;

function walkthrough(overrides: Partial<Walkthrough>): Walkthrough {
  return {
    id: "w1",
    name: "Lobby",
    address: null,
    status: "field-ready",
    updated_at: "2026-05-29T12:00:00Z",
    stats: { floors: 1, nodes: 2, notes: 0, photos: 4, audioMs: 0, fileFormat: "pdf" },
    ...overrides,
  };
}

function props(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}): ComponentProps<typeof HomeIndex> {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-05-29T12:00:00Z"),
    walkthroughs: [
      walkthrough({}),
      walkthrough({
        id: "w2",
        name: "Smith Job - A101 Level 2 Plan",
        project: { id: "p1", name: "Hospital wing" },
        size_bytes: 3140,
        created_at: "2026-05-01T12:00:00Z",
        labels: ["Urgent"],
        stats: { floors: 3, nodes: 7, notes: 0, photos: 1, audioMs: 65000, fileFormat: "pdf" },
      }),
    ],
    templates: [],
    selectMode: false,
    selectedIds: new Set<string>(),
    onToggleSelect: vi.fn(),
    onOpenWalkthrough: vi.fn(),
    onEnterSelectMode: vi.fn(),
    onExitSelectMode: vi.fn(),
    onDeleteSelected: vi.fn(),
    onShareSelected: vi.fn(),
    hasMoreWalkthroughs: false,
    isLoadingMoreWalkthroughs: false,
    loadMoreWalkthroughsError: null,
    onLoadMoreWalkthroughs: vi.fn(),
    onJumpToTemplates: vi.fn(),
    onUpload: vi.fn(),
    ...overrides,
  };
}

describe("Survey's icon set at 1.5 stroke (decision 8)", () => {
  it("draws the vertical ⋮, the three-line filter and its own list glyph", () => {
    const { container } = render(
      <>
        <HomeIcon name="more" />
        <HomeIcon name="filter" />
        <HomeIcon name="listView" />
        <HomeIcon name="cloud" />
      </>,
    );
    const svgs = Array.from(container.querySelectorAll("svg"));
    expect(svgs.map((svg) => svg.getAttribute("data-home-icon"))).toEqual(["more", "filter", "listView", "cloud"]);
    for (const svg of svgs) expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
    // ⋮: three dots in one column.
    const dots = Array.from(svgs[0].querySelectorAll("circle")).map((dot) => dot.getAttribute("cx"));
    expect(new Set(dots).size).toBe(1);
  });
});

describe("account menu (decision 9)", () => {
  it("lists Survey's rows, footer and a confirm before Sign out", () => {
    render(<EditorialSidebar section="home" onChange={vi.fn()} onServices={vi.fn()} templateCount={0} walkthroughCount={0} user={USER} />);
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    const menu = screen.getByTestId("account-menu");
    expect(menu.getAttribute("data-menu-motion")).toBe("up");
    const rows = within(menu).getAllByRole("menuitem").map((row) => row.textContent?.trim());
    expect(rows).toEqual(expect.arrayContaining(["Settings / Account", "Connected services", "Keyboard shortcuts", "Help & support", "Sign out"]));
    expect(menu.textContent).toContain("ada@example.com");
    expect(accountMenuFooterLine()).toMatch(/^Walkthru.*, build .+$/);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    expect(screen.getByText("Sign out of Walkthru?")).toBeTruthy();
  });
});

describe("Get the desktop app (KAL-993)", () => {
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
  const offered = (userAgent: string, maxTouchPoints = 0) => {
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints });
    return offersDesktopApp();
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.kalvoeDesktop;
  });

  it("is offered in a Mac or Windows browser, and nowhere else", () => {
    expect(offered(MAC)).toBe(true);
    expect(offered("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10)).toBe(true);
    expect(offered(MAC, 5)).toBe(false);
    expect(offered("Mozilla/5.0 (Linux; Android 16)", 5)).toBe(false);
    window.kalvoeDesktop = { platform: "darwin" };
    expect(offered(MAC)).toBe(false);
  });

  it("opens the download page from the account menu", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(MAC);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<EditorialSidebar section="home" onChange={vi.fn()} onServices={vi.fn()} templateCount={0} walkthroughCount={0} user={USER} />);
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Get the desktop app" }));
    expect(open).toHaveBeenCalledWith("/desktop-app.html", "_blank", "noopener");
    vi.restoreAllMocks();
  });
});

describe("sorts (Survey's seven, in its order)", () => {
  it("adds Pages, the plan's page count", () => {
    expect(HOME_SORTS.map(([, label]) => label)).toEqual(["File", "Project", "Last opened", "Created", "Last edited", "Pages", "Size"]);
    const rows = [
      walkthrough({ id: "a", stats: { floors: 1, pages: 1, nodes: 0, notes: 0, photos: 0, audioMs: 0, fileFormat: null } }),
      walkthrough({ id: "b", stats: { floors: 1, pages: 5, nodes: 0, notes: 0, photos: 0, audioMs: 0, fileFormat: null } }),
      walkthrough({ id: "c", stats: undefined }),
    ];
    expect(sortHomeWalkthroughs(rows, { key: "pages", dir: "desc" }).map((row) => row.id)).toEqual(["b", "a", "c"]);
  });
});

describe("middle-cut names (Survey's splitFileNameMiddle)", () => {
  it("keeps the sheet's end in view and the whole name", () => {
    const parts = splitFileNameMiddle("Smith Job - A101 Level 2 Plan");
    expect(parts.head + parts.tail).toBe("Smith Job - A101 Level 2 Plan");
    expect(parts.tail).toBe(" - A101 Level 2 Plan");
    expect(splitFileNameMiddle("Short.pdf")).toEqual({ head: "Short.pdf", tail: "" });
  });
});

describe("phone layout (decision 13)", () => {
  it("puts Survey's ☰ title switch in the header, listing the other sections", () => {
    stubPhoneMedia(true);
    const onChange = vi.fn();
    render(<EditorialSidebar section="home" onChange={onChange} templateCount={0} walkthroughCount={0} user={USER} />);
    const button = screen.getByTestId("home-section-switch-button");
    expect(button.textContent).toBe("Documents");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByRole("menu", { name: "Go to" });
    expect(within(menu).getAllByRole("menuitem").map((row) => row.textContent)).toEqual(["Projects", "Templates", "Library"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Templates" }));
    expect(onChange).toHaveBeenCalledWith("templates");
    expect(phoneSectionTitle("archive")).toBe("Archive");
  });

  it("keeps Archive in the avatar menu and drops it below the avatar", () => {
    stubPhoneMedia(true);
    render(<EditorialSidebar section="home" onChange={vi.fn()} templateCount={0} walkthroughCount={0} user={USER} />);
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    const menu = screen.getByTestId("account-menu");
    expect(menu.getAttribute("data-menu-motion")).toBe("");
    expect(within(menu).getByRole("menuitem", { name: "Archive" })).toBeTruthy();
    // A phone has no keys to list.
    expect(within(menu).queryByRole("menuitem", { name: "Keyboard shortcuts" })).toBeNull();
  });

  function PhoneHome(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}) {
    const [slot, setSlot] = useState<HTMLElement | null>(null);
    const [section, setSection] = useState<HomeSection>("home");
    return (
      <>
        <EditorialSidebar section={section} onChange={setSection} templateCount={0} walkthroughCount={2} user={USER} phoneHeaderSlotRef={setSlot} />
        <HomeIndex {...props({ onWalkthroughAction: vi.fn(), ...overrides })} phoneHeaderSlot={slot} />
      </>
    );
  }

  it("puts the count and Select on the header's first row and drops Filter", () => {
    stubPhoneMedia(true);
    render(<PhoneHome />);
    const slot = document.querySelector("[data-home-phone-slot]") as HTMLElement;
    expect(within(slot).getByTestId("home-walkthrough-count").textContent).toMatch(/^2/);
    expect(within(slot).getByRole("button", { name: /select/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Filter/ })).toBeNull();
  });

  it("lists Survey's cards: ⋮ first, the name cut in the middle, project · date · size", () => {
    stubPhoneMedia(true);
    render(<PhoneHome />);
    const row = document.querySelector("[data-home-card='w2']") as HTMLElement;
    expect(row.className).toContain("phone:min-h-16");
    expect(row.className).toContain("phone:grid-cols-[22px_minmax(0,1fr)_52px]!");
    const name = row.querySelector("[data-phone-name]") as HTMLElement;
    expect(name.textContent).toBe("Smith Job - A101 Level 2 Plan");
    expect(name.children).toHaveLength(2);
    expect(row.querySelector("[data-phone-meta]")?.textContent).toMatch(/^Hospital wing · .+ · 3\.1 KB$/);
  });

  it("stands the ⋮, and Select's box, in the middle of the 34px before the name (KAL-1068)", () => {
    stubPhoneMedia(true);
    const { unmount } = render(<PhoneHome />);
    // A 44px tap box from the card's edge, its glyph in the first 34px of it.
    const more = screen.getByRole("button", { name: "More actions for Smith Job - A101 Level 2 Plan" });
    expect(more.className).toContain("phone:left-0");
    expect(more.className).toContain("phone:pr-[10px]");
    expect(more.className).toContain("phone:min-w-[44px]");
    unmount();
    render(<PhoneHome selectMode />);
    // The 22px column plus the 4px before it and the 8px gap after it.
    const cell = document.querySelector("[data-home-card='w2'] [data-ledger-cell='select']") as HTMLElement;
    expect(cell.className).toContain("phone:-ml-1");
    expect(cell.className).toContain("phone:-mr-2");
    expect(cell.querySelector("[data-testid='walkthrough-card-checkbox']")).toBeTruthy();
  });

  it("opens the Details sheet from the row menu", () => {
    stubPhoneMedia(true);
    const onOpenWalkthrough = vi.fn();
    render(<PhoneHome onOpenWalkthrough={onOpenWalkthrough} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions for Smith Job - A101 Level 2 Plan" }));
    const details = screen.getByRole("menuitem", { name: "Details" });
    const rowMenu = details.closest("[role='menu']") as HTMLElement;
    // Open leads the one order every app has (KAL-1001 A37); a phone's Details follows.
    expect(within(rowMenu).getAllByRole("menuitem").map((item) => item.textContent).slice(0, 2)).toEqual(["Open", "Details"]);
    fireEvent.click(details);
    const sheet = screen.getByTestId("phone-details-sheet");
    expect(within(sheet).getByRole("heading", { name: "Smith Job - A101 Level 2 Plan" })).toBeTruthy();
    expect(sheet.textContent).toContain("Pages");
    expect(within(sheet).getByRole("button", { name: "Invite people or copy link" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Export original" })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "Open file" }));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Smith Job - A101 Level 2 Plan");
  });

  it("holds Show, labels, Project, Edited, Sort, list sizes and Export in one menu", () => {
    stubPhoneMedia(true);
    render(<PhoneHome />);
    const control = screen.getByRole("button", { name: "Show and sort documents" });
    expect(control.textContent).toBe("Last edited");
    fireEvent.click(control);
    const menu = screen.getByTestId("home-sort-menu");
    const headings = Array.from(menu.querySelectorAll(".home-sort-menu__heading")).map((node) => node.textContent);
    expect(headings).toEqual(["Show", "Project", "Edited", "Sort"]);
    expect(within(menu).getByRole("menuitemradio", { name: /All files\s*2/ })).toBeTruthy();
    expect(within(menu).getByRole("menuitemradio", { name: /Urgent/ })).toBeTruthy();
    expect(within(menu).getByRole("menuitemradio", { name: "Pages" })).toBeTruthy();
    expect(within(menu).getByRole("menuitemradio", { name: "Tiles" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Export list" })).toBeTruthy();
    // A project is a tick that keeps the menu open.
    fireEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "Hospital wing" }));
    expect(screen.getByTestId("home-sort-menu")).toBeTruthy();
  });
});

describe("drop (decision 16)", () => {
  it("takes every dropped file, anywhere on Documents", () => {
    const onUpload = vi.fn();
    const onUploadMany = vi.fn();
    render(<HomeIndex {...props({ onUpload, onUploadMany })} />);
    const files = [new File(["a"], "a.pdf"), new File(["b"], "b.pdf")];
    const head = document.querySelector("header") as HTMLElement;
    fireEvent.drop(head, { dataTransfer: { files, types: ["Files"] } });
    expect(onUploadMany).toHaveBeenCalledWith(files);
    fireEvent.drop(head, { dataTransfer: { files: [files[0]], types: ["Files"] } });
    expect(onUpload).toHaveBeenCalledWith(files[0]);
  });
});

describe("Preview glide and dialog exits", () => {
  it("keeps the leaving pane as a picture that takes no clicks", () => {
    vi.useFakeTimers();
    try {
      render(<HomeIndex {...props()} />);
      fireEvent.click(document.querySelector("[data-walkthrough-card='w2']") as HTMLElement);
      expect(screen.getByTestId("walkthrough-preview")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /close preview/i }));
      const leaving = document.querySelector("[data-pane-leaving]");
      expect(leaving?.hasAttribute("inert")).toBe(true);
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(document.querySelector("[data-pane-leaving]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
