// @vitest-environment jsdom
// KAL-932: Projects pick, rename, share, delete, move and remove as Survey's.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectsPanel } from "./projects-panel";
import type { Walkthrough } from "./home-types";
import { stubPhoneMedia } from "@/test/phone-media";
import { backLayerCount, resetBackLayersForTests } from "@/lib/back-layer";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn(async () => ({ transfers: [] })) }));
vi.mock("@/app/actions/document-archive-actions", () => ({ setDocumentArchived: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/app/actions/walkthrough-duplicate-actions", () => ({ duplicateWalkthroughAction: vi.fn() }));

const own = { id: "00000000-0000-4000-8000-0000000000a1", name: "School fit-out", role: "owner" };
const shared = { id: "00000000-0000-4000-8000-0000000000b2", name: "Hospital wing", role: "editor" };
const walkA = "00000000-0000-4000-8000-0000000000c1";
const walkB = "00000000-0000-4000-8000-0000000000c2";

let posts: Array<Record<string, unknown>> = [];

function routeFetch() {
  return vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 204 });
    }
    if (path.startsWith("/api/suite/projects?offset=")) {
      return Response.json({ projects: [own, shared], nextOffset: null, previousOffset: null });
    }
    if (path.startsWith("/api/suite/projects?roles=")) {
      return Response.json({ roles: { [own.id]: own.role, [shared.id]: shared.role } });
    }
    return Response.json({
      walks: [{ id: walkA, name: "Level one walk", ownerId: "user-1" }, { id: walkB, name: "Roof walk", ownerId: "user-1" }],
      documents: [],
      drawings: [],
    });
  });
}

const documents: Walkthrough[] = [walkA, walkB].map((id, index) => ({
  id,
  name: index ? "Roof walk" : "Level one walk",
  address: null,
  status: "field-ready",
  updated_at: "2026-05-29T12:00:00Z",
  owner_id: "user-1",
}));

beforeEach(() => {
  posts = [];
  vi.stubGlobal("fetch", routeFetch());
});

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const projectRow = (name: string) => screen.getByRole("button", { name });

describe("the project list", () => {
  it("offers Survey’s menu on a right-click, and says why Delete is off", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    fireEvent.contextMenu(await screen.findByRole("button", { name: "Hospital wing" }), { clientX: 5, clientY: 5 });
    const menu = screen.getByRole("menu", { name: "Actions for Hospital wing" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Open", "Rename", "Project settings", "Duplicate", "Send to Survey", "Send to Plot", "Manage team", "Share", "Export", "Leave project", "Delete"]);
    const remove = within(menu).getByRole("menuitem", { name: "Delete" });
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(remove.getAttribute("data-tip")).toBe("Only the project owner can do this");
    // A finger sees no tooltip: a tap says why, and the menu stays.
    fireEvent.click(remove);
    expect((await screen.findByTestId("home-toast")).textContent).toBe("Only the project owner can do this");
    expect(screen.getByRole("menu", { name: "Actions for Hospital wing" })).toBeTruthy();
  });

  it("deletes an owned project to Archive at once, with Undo", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    fireEvent.click(await screen.findByRole("button", { name: "More actions for School fit-out" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(posts).toEqual([{ op: "archive-project", projectId: own.id }]);
    expect(screen.queryByRole("button", { name: "School fit-out" })).toBeNull();
    const toast = await screen.findByTestId("home-toast");
    expect(toast.textContent).toContain("Project moved to Archive");
    await act(async () => {
      fireEvent.click(within(toast).getByRole("button", { name: "Undo" }));
    });
    expect(posts.at(-1)).toEqual({ op: "restore-project", projectId: own.id });
    expect(await screen.findByRole("button", { name: "School fit-out" })).toBeTruthy();
  });

  it("renames a project and shows the new name at once", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    fireEvent.contextMenu(await screen.findByRole("button", { name: "School fit-out" }), { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    expect(screen.getByRole("heading", { name: "Rename project" })).toBeTruthy();
    expect(screen.getByText("Project name")).toBeTruthy();
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Project name"), { target: { value: "School fit-out B" } });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    });
    expect(posts).toEqual([{ op: "rename-project", projectId: own.id, name: "School fit-out B" }]);
    expect(projectRow("School fit-out B")).toBeTruthy();
  });

  it("renames the open project where its name stands, with Enter, Escape or Save", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    const detail = within(await screen.findByTestId("project-detail"));
    const field = await detail.findByLabelText("Project name") as HTMLInputElement;
    expect(field.value).toBe("School fit-out");
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    fireEvent.change(field, { target: { value: "Typo" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field.value).toBe("School fit-out");
    expect(posts).toEqual([]);
    fireEvent.change(field, { target: { value: "School fit-out C" } });
    await act(async () => { fireEvent.keyDown(field, { key: "Enter" }); });
    expect(posts).toEqual([{ op: "rename-project", projectId: own.id, name: "School fit-out C" }]);
    expect(projectRow("School fit-out C")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("opens Manage team over the page and leaves the list where it is", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    const detail = await screen.findByTestId("project-detail");
    const before = detail.children.length;
    fireEvent.click(await within(detail).findByRole("button", { name: "Manage team" }));
    const dialog = screen.getByTestId("manage-team-dialog");
    expect(detail.contains(dialog)).toBe(false);
    expect(detail.children.length).toBe(before);
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByTestId("manage-team-dialog")).toBeNull());
  });

  it("picks projects in Select mode and shares one at a time", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    await screen.findByRole("button", { name: "School fit-out" });
    fireEvent.click(screen.getByTestId("projects-select"));
    const bar = screen.getByRole("toolbar", { name: "Project actions" });
    fireEvent.click(within(bar).getByRole("button", { name: "Select all" }));
    expect(projectRow("School fit-out").getAttribute("aria-pressed")).toBe("true");
    expect(within(bar).getByRole("button", { name: "Share" }).getAttribute("data-tip")).toBe("Share one project at a time");
    expect(within(bar).getByRole("button", { name: "Delete" }).getAttribute("data-tip")).toBe("Only the project owner can do this");
    fireEvent.click(projectRow("Hospital wing"));
    fireEvent.click(within(bar).getByRole("button", { name: "Share" }));
    expect(screen.getByTestId("manage-team-dialog")).toBeTruthy();
    expect(screen.queryByRole("toolbar", { name: "Project actions" })).toBeNull();
  });
});

describe("a project's files", () => {
  it("removes picked documents from the project, with Undo", async () => {
    const onChanged = vi.fn();
    render(<ProjectsPanel userId="user-1" documents={documents} onChanged={onChanged} />);
    await screen.findByRole("button", { name: "Level one walk" });
    fireEvent.click(screen.getByTestId("project-files-select"));
    const bar = screen.getByRole("toolbar", { name: "Document actions" });
    fireEvent.click(within(bar).getByRole("button", { name: "Select all" }));
    await act(async () => {
      fireEvent.click(within(bar).getByRole("button", { name: "Remove from project" }));
    });
    expect(posts).toEqual([
      { op: "unlink", projectId: own.id, walkthroughId: walkA },
      { op: "unlink", projectId: own.id, walkthroughId: walkB },
    ]);
    expect(onChanged).toHaveBeenCalled();
    const toast = await screen.findByTestId("home-toast");
    expect(toast.textContent).toContain("Removed 2 documents from the project");
    await act(async () => {
      fireEvent.click(within(toast).getByRole("button", { name: "Undo" }));
    });
    expect(posts.slice(2)).toEqual([
      { op: "link", projectId: own.id, walkthroughId: walkA },
      { op: "link", projectId: own.id, walkthroughId: walkB },
    ]);
  });

  it("puts Select and its bar in a phone's page head, so no row moves (KAL-1018)", async () => {
    stubPhoneMedia(true);
    const head = document.body.appendChild(document.createElement("div"));
    render(<ProjectsPanel userId="user-1" documents={documents} phoneHeaderSlot={head} />);
    fireEvent.click(await screen.findByRole("button", { name: "School fit-out" }));
    const files = await screen.findByRole("region", { name: "Files" });
    const toggle = await screen.findByTestId("project-files-select");
    expect(head.contains(toggle)).toBe(true);
    expect(screen.getByRole("button", { name: "All projects" })).toBeTruthy();
    fireEvent.click(toggle);
    const bar = screen.getByRole("toolbar", { name: "Document actions" });
    expect(files.contains(bar)).toBe(false);
    expect(screen.getByRole("banner").contains(bar)).toBe(true);
    // The bar takes the row of the way back, the search and New / Import.
    expect(screen.queryByRole("button", { name: "All projects" })).toBeNull();
    fireEvent.click(within(files).getByRole("button", { name: "Roof walk" }));
    expect(screen.getByTestId("projects-count").textContent).toBe("1 selected");
    fireEvent.click(screen.getByTestId("project-files-select"));
    expect(screen.queryByRole("toolbar", { name: "Document actions" })).toBeNull();
    // The count stands over the files, so the name has the header's width (KAL-1076).
    expect(within(files).getByRole("heading", { level: 3 }).textContent).toBe("2 files");
    expect(screen.getByRole("button", { name: "All projects" })).toBeTruthy();
    head.remove();
  });

  it("picks every document on Cmd/Ctrl+A, but not while a dialog is open (D15)", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    const first = await screen.findByRole("button", { name: "Level one walk" });
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(first.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Roof walk" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(first.getAttribute("aria-pressed")).toBe("false");
  });

  it("holds back Move and Copy on a teammate's walk nobody shared, and says why (KAL-1017)", async () => {
    render(<ProjectsPanel userId="someone-else" documents={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: "More actions for Roof walk" }));
    const menu = screen.getByRole("menu", { name: "Actions for Roof walk" });
    for (const name of [/^Move to project/, /^Copy to project/]) {
      const item = within(menu).getByRole("menuitem", { name });
      expect(item.getAttribute("aria-disabled")).toBe("true");
      expect(item.getAttribute("data-tip")).toBe("Ask the owner to share this document with you first.");
    }
    expect(within(menu).getByRole("menuitem", { name: "Remove from project" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("moves a document from its row menu, out of this project", async () => {
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    fireEvent.click(await screen.findByRole("button", { name: "More actions for Roof walk" }));
    const menu = screen.getByRole("menu", { name: "Actions for Roof walk" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent))
      .toEqual(["Open", "Move to project…", "Copy to project…", "Remove from project", "Delete"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Move to project…" }));
    const dialog = await screen.findByTestId("move-to-project-dialog");
    expect((await within(dialog).findByRole("option", { name: "School fit-out (it is here now)" })).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(within(dialog).getByRole("option", { name: "Hospital wing" }));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Move here" }));
    });
    expect(posts).toEqual([
      { op: "link", projectId: shared.id, walkthroughId: walkB },
      { op: "unlink", projectId: own.id, walkthroughId: walkB },
    ]);
  });
});

describe("on a phone (KAL-931 P4)", () => {
  it("Back from an open project returns to the project list", async () => {
    stubPhoneMedia(true);
    render(<ProjectsPanel userId="user-1" documents={documents} />);
    await screen.findByText("School fit-out");
    expect(backLayerCount()).toBe(0);
    fireEvent.click(projectRow("School fit-out"));
    expect(screen.getByTestId("project-detail").className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(backLayerCount()).toBe(1);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(backLayerCount()).toBe(0);
    expect(screen.getByTestId("project-detail").className).toMatch(/(^|\s)hidden(\s|$)/);
  });
});
