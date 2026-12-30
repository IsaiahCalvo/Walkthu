// @vitest-environment jsdom
// KAL-932: Archive picks several to restore or delete forever, as Survey's.
import { act, cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArchivePanel, sortArchive } from "./archive-panel";
import { stubPhoneMedia } from "@/test/phone-media";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";

const mocks = vi.hoisted(() => ({ list: vi.fn(), setArchived: vi.fn(), remove: vi.fn(), templates: vi.fn(), restoreTemplates: vi.fn() }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: (ids: string[]) => mocks.remove(ids),
}));
vi.mock("@/app/actions/document-archive-actions", () => ({
  listArchivedDocuments: () => mocks.list(),
  setDocumentArchived: (id: string, archived: boolean) => mocks.setArchived(id, archived),
}));
vi.mock("@/app/actions/template-actions", () => ({ deleteTemplatesAction: vi.fn() }));
vi.mock("@/app/actions/template-archive-actions", () => ({
  listArchivedTemplatesAction: () => mocks.templates(),
  restoreTemplatesAction: (ids: string[]) => mocks.restoreTemplates(ids),
  deleteTemplateForeverAction: vi.fn(),
}));

const rows = [{ id: "one", name: "School" }, { id: "two", name: "Office" }, { id: "three", name: "Annex" }];
const names = () => [...document.querySelectorAll("[data-archive-name]")].map((el) => el.textContent);

function phoneLayout() {
  stubPhoneMedia(true);
}

beforeEach(() => {
  mocks.list.mockResolvedValue(rows);
  mocks.templates.mockResolvedValue([]);
  mocks.restoreTemplates.mockResolvedValue({ ok: true });
  mocks.setArchived.mockResolvedValue({ ok: true });
  mocks.remove.mockResolvedValue({ ok: true, deleted: 2 });
});

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Archive", () => {
  it("shows grey rows while it loads, never a loading line", () => {
    mocks.list.mockReturnValue(new Promise(() => {}));
    render(<ArchivePanel onRestore={vi.fn()} />);
    expect(document.querySelector("[data-skeleton='true']")).toBeTruthy();
    expect(screen.queryByText("Loading Archive…", { selector: "p" })).toBeNull();
  });

  it("says the plan's limit when a document can't come back, with the plans beside it", async () => {
    mocks.setArchived.mockResolvedValue({ ok: false, reason: "Free accounts are limited to 2 active documents. Upgrade to Pro for unlimited documents." });
    render(<ArchivePanel onRestore={vi.fn()} />);
    fireEvent.click((await screen.findAllByRole("button", { name: /^Restore/ }))[0]);
    expect(await screen.findByText(/^Free accounts are limited to 2 active documents/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "See plans" })).toBeTruthy();
  });

  it("says why it is empty, and clears a search that finds nothing", async () => {
    mocks.list.mockResolvedValueOnce([]);
    render(<ArchivePanel onRestore={vi.fn()} />);
    expect(await screen.findByText("Nothing in Archive")).toBeTruthy();
    expect(screen.getByTestId("select-mode-toggle").getAttribute("aria-disabled")).toBe("true");
    cleanup();
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByRole("list", { name: "Archived documents, projects and templates" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search archive" }), { target: { value: "gym" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(names()).toEqual(["School", "Office", "Annex"]);
  });

  it("sorts by name and back to newest archived first", async () => {
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByRole("list", { name: "Archived documents, projects and templates" });
    fireEvent.click(screen.getByRole("button", { name: "Sort by Name" }));
    expect(names()).toEqual(["Annex", "Office", "School"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort by Name" }));
    expect(names()).toEqual(["School", "Office", "Annex"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort by Archived" }));
    expect(names()).toEqual(["School", "Office", "Annex"]);
    expect(sortArchive(rows, { key: "archived", dir: "asc" }).map(({ name }) => name)).toEqual(["Annex", "Office", "School"]);
  });

  it("restores the picks and counts what worked", async () => {
    const onRestore = vi.fn();
    mocks.setArchived.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
    render(<ArchivePanel onRestore={onRestore} />);
    await screen.findByRole("list", { name: "Archived documents, projects and templates" });
    fireEvent.click(screen.getByTestId("select-mode-toggle"));
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    fireEvent.click(document.querySelector("[data-archive-row='three']")!, { metaKey: true });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Restore" }));
    });
    expect(mocks.setArchived.mock.calls).toEqual([["one", false], ["two", false]]);
    expect(onRestore).toHaveBeenCalled();
    expect(names()).toEqual(["Office", "Annex"]);
    expect((await screen.findByTestId("home-toast")).textContent).toBe("1 restored, 1 failedUndo");
  });

  it("lists archived templates beside documents and restores one (KAL-1001)", async () => {
    mocks.templates.mockResolvedValue([{ id: "t", name: "School walk", archivedAt: "2026-12-24T10:00:00Z", categories: ["Camera"] }]);
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByText("School walk", { selector: "[data-archive-name]" });
    fireEvent.click(screen.getByTestId("select-mode-toggle"));
    fireEvent.click(document.querySelector("[data-archive-row='t']")!);
    await act(async () => {
      fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Restore" }));
    });
    expect(mocks.restoreTemplates).toHaveBeenCalledWith(["t"]);
    expect(names()).not.toContain("School walk");
  });

  it("deletes the picks forever only after a confirm", async () => {
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByRole("list", { name: "Archived documents, projects and templates" });
    fireEvent.click(screen.getByTestId("select-mode-toggle"));
    fireEvent.click(document.querySelector("[data-archive-row='one']")!);
    fireEvent.click(document.querySelector("[data-archive-row='three']")!, { shiftKey: true });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Delete forever" }));
    });
    expect(screen.getByText("Delete 3 documents forever?")).toBeTruthy();
    expect(mocks.remove).not.toHaveBeenCalled();
    const closed: string[] = [];
    const removeClose = addWalkthroughEventListener("walkthrough.close", (event) => closed.push(event.detail!.walkthroughId));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete forever" }));
    });
    removeClose();
    expect(mocks.remove).toHaveBeenCalledWith(["one", "two", "three"]);
    // An open tab of a deleted document closes.
    expect(closed).toEqual(["one", "two", "three"]);
    expect((await screen.findByTestId("home-toast")).textContent).toBe("3 documents deleted");
    expect(screen.queryByTestId("select-mode-bar")).toBeNull();
  });

  it("on a phone, a tap on a row starts Select mode with it picked", async () => {
    phoneLayout();
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByText("Office");
    fireEvent.click(document.querySelector("[data-archive-row='two']")!);
    expect(screen.getByTestId("select-mode-toggle").textContent).toBe("Done");
    expect(document.querySelector("[data-archive-row='two']")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("on a phone, one menu beside the search picks the type and the sort, as Survey's (KAL-1018)", async () => {
    phoneLayout();
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByText("Office");
    expect(screen.queryByRole("button", { name: "Sort by Name" })).toBeNull();
    const button = screen.getByRole("button", { name: "Show and sort Archive" });
    expect(button.textContent).toBe("Most recently archived");
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "File" }));
    expect(names()).toEqual(["Annex", "Office", "School"]);
    expect(button.textContent).toBe("File");
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Projects" }));
    expect(button.textContent).toBe("Projects");
    expect(screen.getByText("No archived items of this type")).toBeTruthy();
  });

  it("on a phone, Back leaves Select mode before it leaves the page (P4)", async () => {
    phoneLayout();
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByText("Office");
    fireEvent.click(document.querySelector("[data-archive-row='two']")!);
    expect(screen.getByTestId("select-mode-toggle").textContent).toBe("Done");
    await act(async () => {
      // jsdom goes back later, on its own time: wait for it, not for a set time.
      const wentBack = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
      window.history.back();
      await wentBack;
    });
    await waitFor(() => expect(screen.getByTestId("select-mode-toggle").textContent).not.toBe("Done"));
    expect(document.querySelector("[data-archive-row='two']")!.getAttribute("aria-pressed")).not.toBe("true");
  });

  it("picks every row on Cmd/Ctrl+A and lets go on Escape (D15)", async () => {
    render(<ArchivePanel onRestore={vi.fn()} />);
    await screen.findByRole("list", { name: "Archived documents, projects and templates" });
    fireEvent.keyDown(window, { key: "a", metaKey: true });
    expect(document.querySelectorAll("[aria-pressed='true'][data-archive-row]")).toHaveLength(3);
    fireEvent.keyDown(window, { key: "Escape" });
    expect([...document.querySelectorAll("button[aria-pressed='true']")].filter((el) => el.textContent?.match(/School|Office|Annex/))).toHaveLength(0);
  });
});
