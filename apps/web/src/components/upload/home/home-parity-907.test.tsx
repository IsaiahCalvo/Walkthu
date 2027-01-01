// @vitest-environment jsdom
// KAL-907 (Home parity, Survey is the standard): a live check of Walkthru
// against Survey found Settings > General laid out differently, a narrow
// blank sliver for a row's picture, an empty line under the Preview's name,
// blank Project and Size cells, and the rail's Projects and Templates 2px
// higher than Survey's.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { resetWalkthroughThumbnailCacheForTests, WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { AccountSection, joinDisplayName, splitDisplayName } from "./settings-account-section";
import { EditorialSidebar } from "./home-sidebar";
import { WalkthroughCard } from "./walkthrough-card";
import { previewMeta, WalkthroughPreviewPane } from "./walkthrough-preview-pane";
import type { Walkthrough } from "./home-types";

const refresh = vi.fn();
const updateDisplayNameAction = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh }) }));
vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
  updateDisplayNameAction: (...args: unknown[]) => updateDisplayNameAction(...args),
  deleteAccountAction: vi.fn(),
}));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");

const user = {
  id: "user-1",
  email: "owner@example.com",
  verifiedDeletionEmail: "owner@example.com",
  displayName: "Ada Byron King",
  preferences: DEFAULT_USER_PREFERENCES,
  accountPlan: "free" as const,
  billingPlanId: "free" as const,
};

function walk(over: Partial<Walkthrough> = {}): Walkthrough {
  return {
    id: "w-parity",
    name: "Level 3",
    address: null,
    status: "draft",
    updated_at: "2026-12-12T16:41:00.000Z",
    ...over,
  };
}

beforeEach(() => {
  resetWalkthroughThumbnailCacheForTests();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Settings > General, as Survey's", () => {
  it("lays out Profile, Display, Sharing defaults and Account, with no Sessions or Danger zone", () => {
    render(<AccountSection user={user} />);
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Profile", "Display", "Sharing defaults", "Account"]);
    expect(screen.queryByText("Sessions")).toBeNull();
    expect(screen.queryByText("Danger zone")).toBeNull();
    // No intro paragraph above Profile, and no text fields until Edit profile.
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
  });

  it("shows Profile as read-only rows with Edit profile in its heading line", () => {
    render(<AccountSection user={user} />);
    const profile = screen.getByRole("heading", { name: "Profile" }).closest("section")!;
    const head = profile.querySelector("[data-settings-section-head]")!;
    expect(within(head as HTMLElement).getByRole("button", { name: "Edit profile" }).className).toContain("min-h-7");
    const rows = Array.from(profile.querySelectorAll("[data-profile-row]")).map((row) => [
      row.querySelector("dt")?.textContent,
      row.querySelector("dd > span")?.textContent,
    ]);
    expect(rows).toEqual([
      ["First name", "Ada"],
      ["Last name", "Byron King"],
      ["Email", "owner@example.com"],
    ]);
    expect(within(profile).getByText("You can’t change your email.")).toBeTruthy();
    // Survey's 120px label column, 16px gap, 10px above and below.
    const row = profile.querySelector("[data-profile-row]")!;
    expect(row.className).toContain("grid-cols-[120px_minmax(0,1fr)]");
    expect(row.className).toContain("gap-4");
    expect(row.className).toContain("py-2.5");
  });

  it("says Not set for an empty name", () => {
    render(<AccountSection user={{ ...user, displayName: null }} />);
    const first = document.querySelector("[data-profile-row='First name'] dd")!;
    expect(first.textContent).toBe("Not set");
    expect(first.hasAttribute("data-empty")).toBe(true);
  });

  it("edits the name in Profile's place and saves it as the one display name", async () => {
    updateDisplayNameAction.mockResolvedValue({ ok: true, displayName: "Ada Lovelace" });
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    // Survey's edit view: the form alone, the other sections out of the way.
    expect(screen.queryByRole("heading", { name: "Display" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Account" })).toBeNull();
    const first = screen.getByLabelText("First name") as HTMLInputElement;
    const last = screen.getByLabelText("Last name") as HTMLInputElement;
    expect([first.value, last.value]).toEqual(["Ada", "Byron King"]);
    expect((screen.getByLabelText("Email") as HTMLInputElement).disabled).toBe(true);
    const save = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(last, { target: { value: "Lovelace" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(updateDisplayNameAction).toHaveBeenCalledWith("Ada Lovelace"));
    await screen.findByRole("heading", { name: "Display" });
    expect(document.querySelector("[data-profile-row='Last name'] dd")?.textContent).toBe("Lovelace");
    expect(refresh).toHaveBeenCalled();
  });

  it("keeps keyboard focus as Edit profile and its form swap places", () => {
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    expect(document.activeElement).toBe(screen.getByLabelText("First name"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit profile" }));
  });

  it("cancels an edit without saving", () => {
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Grace" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(updateDisplayNameAction).not.toHaveBeenCalled();
    expect(document.querySelector("[data-profile-row='First name'] dd")?.textContent).toBe("Ada");
  });

  it("splits and joins the display name without changing it", () => {
    expect(splitDisplayName("  Ada  Byron King ")).toEqual({ first: "Ada", last: "Byron King" });
    expect(splitDisplayName("")).toEqual({ first: "", last: "" });
    expect(joinDisplayName(" Ada ", "Byron King")).toBe("Ada Byron King");
    expect(joinDisplayName("Ada", "")).toBe("Ada");
  });

  it("puts Appearance in a Display row: words left, the compact control right", () => {
    render(<AccountSection user={user} />);
    const row = document.querySelector<HTMLElement>("[data-pref-row='appearance']")!;
    expect(row.className).toContain("justify-between");
    expect(within(row).getByText("Appearance").className).toContain("font-semibold");
    expect(within(row).getByText("Light, dark, or the same as this device. Saved on this device.")).toBeTruthy();
    const group = within(row).getByRole("radiogroup", { name: "Appearance" });
    expect(group.getAttribute("data-segment-size")).toBe("sm");
    // Survey's ButtonGroup size="sm": 26px picks of 11px words, 10px in.
    expect(within(group).getByRole("radio", { name: "Light" }).className).toContain("min-h-[26px]");
    expect(within(group).getByRole("radio", { name: "Light" }).className).toContain("text-[11px]");
    expect(within(group).getByRole("radio", { name: "Light" }).className).toContain("px-2.5");
  });

  it("lays the Account actions out as Survey's rows, the ways in first, Delete last and red", () => {
    render(<AccountSection user={user} />);
    const account = screen.getByRole("heading", { name: "Account" }).closest("section")!;
    const rows = Array.from(account.querySelectorAll<HTMLElement>("[data-pref-row]"));
    expect(rows.map((row) => row.getAttribute("data-pref-row"))).toEqual(["sign-in-security", "your-data", "sign-out", "delete-account"]);
    expect(within(rows[1]!).getByText("Your data")).toBeTruthy();
    expect(within(rows[1]!).getByRole("button", { name: "Download my data" }).getAttribute("type")).toBe("button");
    expect(within(rows[2]!).getByText("Sign out of Walkthru on this device.")).toBeTruthy();
    expect(within(rows[2]!).getByRole("button", { name: "Sign out" }).getAttribute("type")).toBe("submit");
    expect(within(rows[3]!).getByText("Permanently remove your account and its data.")).toBeTruthy();
    expect(within(rows[3]!).getByRole("button", { name: "Delete account" }).className).toContain("text-[var(--danger-text)]");
    for (const row of rows) expect(row.className).toContain("items-center");
    // Survey's 18px between rows, across the wrappers each row sits in.
    expect(account.querySelector("form")!.className).toContain("mt-[18px]");
    expect(account.querySelector("[data-account-delete]")!.className).toContain("mt-[18px]");
  });

  it("keeps Sharing defaults in the same row pattern after Display", () => {
    render(<AccountSection user={user} />);
    const sharing = screen.getByRole("heading", { name: "Sharing defaults" }).closest("section")!;
    const titles = Array.from(sharing.querySelectorAll<HTMLElement>("[data-pref-row]")).map((row) => row.getAttribute("data-pref-row"));
    expect(titles).toEqual(["Default expiry"]);
    // Survey's own times (KAL-1001).
    expect(within(sharing).getAllByRole("radio").map((pick) => pick.textContent)).toEqual(["4h", "1d", "1w", "1mo", "2mo", "6mo"]);
    expect(within(sharing).getByRole("radiogroup", { name: "Default expiry" }).getAttribute("data-segment-size")).toBe("sm");
  });

  it("uses Survey's heading and section values", () => {
    render(<AccountSection user={user} />);
    for (const name of ["Display", "Sharing defaults", "Account"]) {
      const heading = screen.getByRole("heading", { name });
      // .account-section h3: 15px/700 at -0.02em, 16px under it.
      for (const cls of ["text-[15px]", "font-bold", "tracking-[-0.02em]", "mb-4"]) expect(heading.className).toContain(cls);
      // .account-section: 14px either side of a line, none on the last.
      const section = heading.closest("section")!;
      for (const cls of ["mb-[14px]", "pb-[14px]", "border-b", "last:border-b-0"]) expect(section.className).toContain(cls);
    }
  });
});

describe("Home list row picture, as Survey's", () => {
  it("draws Survey's framed box at a plan sheet's shape, with its stand-in sheet, when there is no picture", () => {
    const { container } = render(<WalkthroughThumbnail walkthroughId="no-plan" variant="row" />);
    const frame = container.querySelector<HTMLElement>('[data-thumbnail-frame="row"]')!;
    // 45 x 30 in the medium list, not a portrait sliver.
    expect([frame.style.width, frame.style.height]).toEqual(["45px", "30px"]);
    expect(frame.getAttribute("data-blank")).toBe("true");
    expect(frame.className).toContain("home-row-sheet");
    expect(frame.className).toContain("border-[var(--border)]");
    expect(frame.className).toContain("rounded-[2px]");
    // The stand-in is Survey's plain sheet of faint lines, not a drawing.
    expect(frame.querySelector("svg")).toBeNull();
  });

  it("keeps the stand-in sheet's paper and lines in globals.css, the same in light and dark", () => {
    expect(css).toMatch(/\.home-row-sheet \{ position: relative; background: #ffffff; \}/);
    expect(css).toContain("inset: 14% 16% 46% 16%;");
    expect(css).toContain("repeating-linear-gradient(180deg, rgba(20, 20, 20, 0.12) 0 2px, transparent 2px 7px)");
  });

  it("frames a loading picture on raised-1 with the line, as Survey's", () => {
    const { container } = render(
      <WalkthroughThumbnail
        walkthroughId="loading"
        variant="row"
        thumbnail={{ format: "png", signedUrl: "https://example.test/plan.png", originalFilename: "plan.png", width: 1500, height: 1000 }}
      />,
    );
    const frame = container.querySelector<HTMLElement>('[data-thumbnail-frame="row"]')!;
    expect(frame.style.background).toBe("var(--surface-2)");
    expect([frame.style.width, frame.style.height]).toEqual(["45px", "30px"]);
    fireEvent.load(container.querySelector("img")!);
    // Loaded: the page fits inside the box on the panel (--surface-1).
    expect(frame.style.background).toBe("var(--surface-1)");
    expect(container.querySelector("img")!.className).toContain("object-contain");
  });
});

describe("Preview pane line under the name", () => {
  it("says where it is, its size and its pages, each when known", () => {
    expect(previewMeta(walk({ project: { id: "p", name: "Hospital wing" }, size_bytes: 3174, stats: { floors: 1, pages: 24 } as never })))
      .toBe("Hospital wing · 3.2 KB · 24 pages");
    // No project: the site address is where it is.
    expect(previewMeta(walk({ address: "12 Main St", size_bytes: 353_900 }))).toBe("12 Main St · 353.9 KB");
    expect(previewMeta(walk({ stats: { floors: 1, pages: 1 } as never }))).toBe("1 page");
    // One plan can hold many pages: with no page count it says none (KAL-1001).
    expect(previewMeta(walk({ size_bytes: 3174, stats: { floors: 1 } as never }))).toBe("3.2 KB");
    // Never an empty line.
    expect(previewMeta(walk())).toBe("No details");
  });

  it("fills the pane's line", () => {
    render(<WalkthroughPreviewPane walkthrough={walk({ address: "12 Main St" })} onClose={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByTestId("walkthrough-preview-meta").textContent).toBe("12 Main St");
  });
});

describe("Project and Size cells", () => {
  function row(w: Walkthrough) {
    render(<WalkthroughCard w={w} layout="list" selectMode={false} selected={false} onClick={vi.fn()} />);
    const card = document.querySelector<HTMLElement>(`[data-walkthrough-card='${w.id}']`)!;
    return (name: string) => card.querySelector<HTMLElement>(`[data-ledger-cell="${name}"]`)!;
  }

  it("leaves no project blank and shows a dash for an unknown size, in quiet ink", () => {
    const cell = row(walk());
    expect(cell("project").textContent).toBe("");
    expect(cell("project").hasAttribute("data-empty")).toBe(true);
    expect(cell("size").textContent).toBe("—");
    expect(cell("size").style.color).toBe("var(--ink-muted)");
  });

  it("shows the project and the plan file's size when known", () => {
    const cell = row(walk({ project: { id: "p", name: "Tower" }, size_bytes: 3174 }));
    expect(cell("project").textContent).toBe("Tower");
    expect(cell("size").textContent).toBe("3.2 KB");
    expect(cell("size").style.color).toBe("var(--ink)");
  });
});

describe("Rail rows, as Survey's", () => {
  it("keeps Documents, its fold, Projects and Templates in one column 2px apart, as Survey's .nav", () => {
    render(<EditorialSidebar section="home" onChange={vi.fn()} walkthroughCount={0} />);
    const rows = document.querySelector<HTMLElement>("[data-home-nav-rows]")!;
    for (const cls of ["flex", "flex-col", "gap-0.5", "phone:contents"]) expect(rows.className.split(/\s+/)).toContain(cls);
    const children = Array.from(rows.children);
    expect(children[0]!.hasAttribute("data-docs-nav-row")).toBe(true);
    // The fold's -2px takes back its own gap, so the rows round it stay 2px apart when shut.
    expect(children[1]!.hasAttribute("data-docs-nav-fold")).toBe(true);
    expect(children[1]!.className).toContain("-mt-0.5");
    expect(within(rows).getByRole("button", { name: "Projects" })).toBeTruthy();
    expect(within(rows).getByRole("button", { name: "Templates" })).toBeTruthy();
    // Survey's 28.8px rows.
    expect(within(rows).getByRole("button", { name: "Projects" }).className).toContain("h-[28.8px]");
  });
});
