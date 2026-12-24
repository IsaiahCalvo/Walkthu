// @vitest-environment jsdom
// KAL-976: on a phone every Home page fills the rail's own header row (title,
// count, Select), so the title is never drawn twice, and row 2 holds the
// search and the page's New button.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { stubPhoneMedia } from "@/test/phone-media";

const mocks = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: vi.fn() }));
vi.mock("@/app/actions/document-archive-actions", () => ({
  listArchivedDocuments: () => mocks.list(),
  setDocumentArchived: vi.fn(),
}));
vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn(async () => ({ transfers: [] })) }));

import { ArchivePanel } from "./archive-panel";
import { ProjectsPanel } from "./projects-panel";

function Page({ children }: { children: (slot: HTMLElement | null) => ReactElement }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <>
      <div ref={setSlot} data-testid="rail-row" />
      {slot ? children(slot) : null}
    </>
  );
}

function projects(list: { id: string; name: string }[]) {
  vi.stubGlobal("fetch", vi.fn(async () =>
    Response.json({ projects: list, nextOffset: null, previousOffset: null })));
}

beforeEach(() => stubPhoneMedia(true));
afterEach(() => {
  resetBackLayersForTests();
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("a phone's header row", () => {
  it("holds Projects' count, with New project beside the search and no second title", async () => {
    projects([{ id: "p1", name: "School" }, { id: "p2", name: "Clinic" }]);
    render(<Page>{(slot) => <ProjectsPanel phoneHeaderSlot={slot} />}</Page>);
    await screen.findByText("School");
    const row = screen.getByTestId("rail-row");
    expect(within(row).getByTestId("projects-count").textContent).toBe("2 projects");
    expect(screen.queryByRole("heading", { name: "Projects" })).toBeNull();
    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "New project" }));
    expect(await screen.findByRole("textbox", { name: "Project name" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("shows the one empty look when there are no projects", async () => {
    projects([]);
    render(<Page>{(slot) => <ProjectsPanel phoneHeaderSlot={slot} />}</Page>);
    expect(await within(await screen.findByTestId("project-list-rows")).findByText("No projects yet")).toBeTruthy();
    expect(document.querySelector('[data-home-empty="folder"]')).toBeTruthy();
  });

  it("holds Archive's count and Select; the actions take the search's row", async () => {
    mocks.list.mockResolvedValue([{ id: "one", name: "School", archivedAt: "2026-12-01T00:00:00Z" }]);
    render(<Page>{(slot) => <ArchivePanel onRestore={vi.fn()} phoneHeaderSlot={slot} />}</Page>);
    await screen.findByText("School");
    const row = screen.getByTestId("rail-row");
    expect(within(row).getByTestId("archive-count").textContent).toBe("1 item");
    expect(screen.queryByRole("heading", { name: "Archive" })).toBeNull();
    fireEvent.click(within(row).getByTestId("select-mode-toggle"));
    expect(within(row).getByTestId("archive-count").textContent).toBe("0 selected");
    expect(screen.queryByRole("searchbox", { name: "Search archive" })).toBeNull();
    expect(within(screen.getByRole("banner")).getByRole("toolbar")).toBeTruthy();
    expect(screen.getByTestId("archive-card").className).toContain("flex-1");
  });
});
