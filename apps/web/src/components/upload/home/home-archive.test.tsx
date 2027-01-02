// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { EditorialSidebar } from "./home-sidebar";
import { ArchivePanel } from "./archive-panel";

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: vi.fn() }));
vi.mock("@/app/actions/document-archive-actions", () => ({
  listArchivedDocuments: async () => [{ id: "one", name: "School" }, { id: "two", name: "Office" }],
  setDocumentArchived: vi.fn(),
}));

afterEach(cleanup);

it("shows the canonical Templates clipboard lines and a named Archive nav item", () => {
  render(<EditorialSidebar section="archive" onChange={vi.fn()} templateCount={0} walkthroughCount={0} />);
  const paths = screen.getByRole("button", { name: "Templates" }).querySelectorAll("path");
  expect(Array.from(paths).slice(1).map((path) => path.getAttribute("d")))
    .toEqual(["M7 10H17", "M7 13H17", "M7 16H15", "M7 19H16"]);
  expect(screen.getByRole("button", { name: "Archive" }).getAttribute("aria-current")).toBe("page");
});

it("filters Archive by document name and distinguishes an empty search", async () => {
  render(<ArchivePanel onRestore={vi.fn()} />);
  expect(await screen.findByRole("button", { name: "School" })).toBeTruthy();
  const search = screen.getByRole("searchbox", { name: "Search archive" });
  fireEvent.change(search, { target: { value: " office " } });
  expect(screen.queryByRole("button", { name: "School" })).toBeNull();
  expect(screen.getByRole("button", { name: "Office" })).toBeTruthy();
  fireEvent.change(search, { target: { value: "gym" } });
  expect(screen.getByText("No archived items match your search")).toBeTruthy();
});

it("uses Document name and active documents in the relevant UI copy", () => {
  const paths = [
    "./rename-walkthrough-dialog.tsx",
    "./settings-account-page.tsx",
    "./settings-plan-page.tsx",
    "./settings-plan-picker-model.ts",
    "../../../app/actions/walkthrough-upload-actions.ts",
    "../../../app/actions/walkthrough-duplicate-actions.ts",
    "../../../app/api/suite/projects/route.ts",
  ];
  for (const path of paths) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    expect(source).not.toMatch(/walkthrough name|active walkthroughs/i);
  }
});
