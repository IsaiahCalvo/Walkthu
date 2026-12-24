// @vitest-environment jsdom
// KAL-1001: Archive's preview pane, More and right-click menu, type filter,
// Undo, and the words for how long a thing is kept.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArchivePanel, KEPT_UNTIL_DELETED, keptFor } from "./archive-panel";

const mocks = vi.hoisted(() => ({
  list: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), projects: vi.fn(), archiveProject: vi.fn(), restoreProject: vi.fn(),
}));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: (ids: string[]) => mocks.remove(ids),
}));
vi.mock("@/app/actions/document-archive-actions", () => ({
  listArchivedDocuments: () => mocks.list(),
  setDocumentArchived: (id: string, archived: boolean) => mocks.setArchived(id, archived),
}));
vi.mock("@/lib/suite/project-client", () => ({
  listArchivedSuiteProjects: () => mocks.projects(),
  archiveSuiteProject: (id: string) => mocks.archiveProject(id),
  restoreSuiteProject: (id: string) => mocks.restoreProject(id),
}));

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 - 1_000).toISOString();

beforeEach(() => {
  mocks.list.mockResolvedValue([
    { id: "one", name: "School", archived_at: "2026-12-10T12:00:00Z", updated_at: "2026-12-01T12:00:00Z", floors: 3 },
    { id: "two", name: "Office", archived_at: "2026-12-09T12:00:00Z", updated_at: "2026-12-02T12:00:00Z", floors: 1 },
  ]);
  mocks.projects.mockResolvedValue([
    { id: "proj", name: "Old job", archivedAt: "2026-12-01T12:00:00Z", expiresAt: inDays(2), documentCount: 4 },
  ]);
  mocks.setArchived.mockResolvedValue({ ok: true });
  mocks.archiveProject.mockResolvedValue(undefined);
  mocks.restoreProject.mockResolvedValue(undefined);
  mocks.remove.mockResolvedValue({ ok: true, deleted: 1 });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const row = (id: string) => document.querySelector<HTMLElement>(`[data-archive-row='${id}']`)!;
const names = () => [...document.querySelectorAll("[data-archive-name]")].map((el) => el.textContent);
async function open() {
  render(<ArchivePanel onRestore={vi.fn()} />);
  await screen.findByRole("button", { name: "School" });
}

it("shows the first row in the pane, then the row that is picked", async () => {
  await open();
  const pane = () => screen.getByTestId("archive-preview");
  expect(within(pane()).getByRole("heading", { name: "School" })).toBeTruthy();
  expect(pane().textContent).toContain("Document · 3 pages");
  expect(pane().textContent).toContain(KEPT_UNTIL_DELETED);
  expect(pane().textContent).toContain("Dec 1, 2026");
  fireEvent.click(row("proj"));
  expect(within(pane()).getByRole("heading", { name: "Old job" })).toBeTruthy();
  expect(pane().textContent).toContain("2 days");
  fireEvent.click(within(pane()).getByRole("button", { name: "Close preview" }));
  await waitFor(() => expect(screen.queryByTestId("archive-preview")).toBeNull());
  // A click on a row brings it back.
  fireEvent.click(row("two"));
  expect(within(pane()).getByRole("heading", { name: "Office" })).toBeTruthy();
});

it("says how long each is kept: a document until you delete it, a project its real days", () => {
  expect(keptFor({ expiresAt: null })).toBe("Kept until you delete it");
  expect(keptFor({ expiresAt: inDays(12) })).toBe("12 days");
  expect(keptFor({ expiresAt: inDays(1) })).toBe("1 day");
});

it("opens the same menu from More and from a right click", async () => {
  await open();
  const items = () => within(screen.getByRole("menu")).getAllByRole("menuitem").map((item) => item.textContent);
  fireEvent.click(screen.getByRole("button", { name: "More actions for Office" }));
  expect(items()).toEqual(["Restore", "Delete forever"]);
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  fireEvent.contextMenu(row("two"), { button: 2, clientX: 40, clientY: 40 });
  expect(items()).toEqual(["Restore", "Delete forever"]);
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Delete forever" })); });
  expect(mocks.remove).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete forever" }));
  });
  expect(mocks.remove).toHaveBeenCalledWith(["two"]);
  expect(names()).toEqual(["School", "Old job"]);
});

it("never deletes a project from the menu, and says where that is done", async () => {
  await open();
  fireEvent.contextMenu(row("proj"), { button: 2, clientX: 40, clientY: 40 });
  const forever = screen.getByRole("menuitem", { name: "Delete forever" });
  expect(forever.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(forever);
  expect(mocks.remove).not.toHaveBeenCalled();
});

it("restores with a toast whose Undo puts the document back in Archive", async () => {
  await open();
  await act(async () => {
    fireEvent.click(within(screen.getByTestId("archive-preview")).getByRole("button", { name: "Restore" }));
  });
  const toast = await screen.findByTestId("home-toast");
  expect(toast.textContent).toBe("Restored “School”Undo");
  expect(names()).toEqual(["Office", "Old job"]);
  await act(async () => { fireEvent.click(within(toast).getByRole("button", { name: "Undo" })); });
  expect(mocks.setArchived.mock.calls).toEqual([["one", false], ["one", true]]);
  expect(names()).toEqual(["School", "Office", "Old job"]);
});

it("filters by type from the button that names what shows", async () => {
  await open();
  const button = screen.getByTestId("archive-filter");
  expect(button.textContent).toBe("All types");
  fireEvent.click(button);
  const menu = screen.getByTestId("archive-filter-menu");
  expect(menu.textContent).toContain("Show");
  fireEvent.click(within(menu).getByText("Projects"));
  expect(names()).toEqual(["Old job"]);
  expect(screen.getByTestId("archive-filter").textContent).toBe("Projects");
  expect(screen.getByTestId("archive-count").textContent).toBe("1 item");
});

it("picks several with the same square buttons as Documents, and dims Delete forever for a project", async () => {
  await open();
  fireEvent.click(screen.getByTestId("select-mode-toggle"));
  fireEvent.click(row("one"));
  const bar = screen.getByRole("toolbar");
  const forever = within(bar).getByRole("button", { name: "Delete forever" });
  expect(forever.getAttribute("aria-disabled")).not.toBe("true");
  fireEvent.click(row("proj"));
  expect(within(bar).getByRole("button", { name: "Delete forever" }).getAttribute("aria-disabled")).toBe("true");
  expect(within(bar).getByRole("button", { name: "Restore" }).getAttribute("aria-disabled")).not.toBe("true");
});
