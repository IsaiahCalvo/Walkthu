// @vitest-environment jsdom
// Walkthru #952 (suite keyboard pass, Dec 8): the Share menu's rows could
// not be reached from the keyboard, and the account menus ignored the
// arrows. Each now works as Survey's and Plot's menus do: focus goes to the
// first row on open, the arrows move between rows, Escape closes it onto
// its button, and Tab out of it closes it onto its button.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/components/viewer/pdf-export-button", () => ({
  PdfExportButton: ({ mode }: { mode?: "download" | "print" }) => (
    <button type="button" role="menuitem">
      {mode === "print" ? "Print" : "Download PDF"}
    </button>
  ),
}));
vi.mock("@/components/viewer/share-modal", () => ({ ShareModal: () => null }));

import { ViewerShareMenu } from "@/components/viewer/viewer-share-menu";
import { AvatarMenu } from "@/components/tab-shell/avatar-menu";
import { EditorialSidebar } from "@/components/upload/home/home-sidebar";

afterEach(cleanup);

const active = () => document.activeElement as HTMLElement | null;
const label = (node: HTMLElement | null) => (node?.textContent ?? "").trim();

describe("the Share menu from the keyboard (#952)", () => {
  function open() {
    render(<ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />);
    const button = screen.getByRole("button", { name: "Share or export" });
    button.focus();
    fireEvent.click(button);
    return { button, menu: screen.getByRole("menu", { name: "Share or export" }) };
  }

  it("puts focus on the first row when it opens", () => {
    open();
    expect(label(active())).toBe("Share walkthrough");
  });

  it("moves between rows with the arrows, Home and End, and wraps", () => {
    const { menu } = open();
    const rows = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter(
      (row) => !row.matches(":disabled"),
    );
    fireEvent.keyDown(active()!, { key: "ArrowDown" });
    expect(active()).toBe(rows[1]);
    fireEvent.keyDown(active()!, { key: "End" });
    expect(active()).toBe(rows[rows.length - 1]);
    fireEvent.keyDown(active()!, { key: "ArrowDown" });
    expect(active()).toBe(rows[0]);
    fireEvent.keyDown(active()!, { key: "ArrowUp" });
    expect(active()).toBe(rows[rows.length - 1]);
    fireEvent.keyDown(active()!, { key: "Home" });
    expect(active()).toBe(rows[0]);
  });

  it("closes on Escape with focus back on Share", () => {
    const { button } = open();
    fireEvent.keyDown(active()!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(active()).toBe(button);
  });

  it("closes onto Share when Shift+Tab leaves it", () => {
    const { button } = open();
    fireEvent.keyDown(active()!, { key: "Tab", shiftKey: true });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(active()).toBe(button);
  });
});

describe("the tab strip's account menu from the keyboard (#952)", () => {
  it("opens on its first row, takes the arrows and closes onto its button", () => {
    render(<AvatarMenu user={{ id: "u1", email: "person@example.com", displayName: "Pat" }} />);
    const button = screen.getByRole("button", { name: "User menu" });
    button.focus();
    fireEvent.click(button);
    const menu = screen.getByRole("menu");
    const rows = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    expect(rows.length).toBeGreaterThan(1);
    expect(active()).toBe(rows[0]);
    fireEvent.keyDown(active()!, { key: "ArrowDown" });
    expect(active()).toBe(rows[1]);
    fireEvent.keyDown(active()!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(active()).toBe(button);
  });
});

describe("Home's account menu from the keyboard (#952)", () => {
  it("opens on its first row, takes the arrows and closes onto its button", () => {
    render(
      <EditorialSidebar
        section="templates"
        onChange={vi.fn()}
        templateCount={0}
        walkthroughCount={0}
        user={{ id: "u1", email: "person@example.com", displayName: "Pat" } as never}
      />,
    );
    const button = screen.getByRole("button", { name: "Account menu" });
    button.focus();
    fireEvent.click(button);
    // jsdom has no layout, so the phone-only Archive row counts as shown.
    expect(label(active())).toMatch(/Archive|Settings \/ Account/);
    const first = active();
    fireEvent.keyDown(active()!, { key: "ArrowDown" });
    expect(active()).not.toBe(first);
    expect(active()?.classList.contains("hub-menu-row")).toBe(true);
    fireEvent.keyDown(active()!, { key: "End" });
    expect(label(active())).toBe("Sign out");
    fireEvent.keyDown(active()!, { key: "Escape" });
    // It fades out (Survey's 80ms menu exit): the leaving copy has no rows.
    expect(screen.queryByRole("menuitem", { name: "Settings / Account" })).toBeNull();
    expect(active()).toBe(button);
  });
});
