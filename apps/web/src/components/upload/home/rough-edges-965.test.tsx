// @vitest-environment jsdom
// Walkthru #965 (rough-edges sweep, Dec 8): a bad /import link and a project
// you can't open both left you stuck. Each now offers the way back to Home.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportTransfer } from "@/app/import/import-transfer";
import { ProjectsPanel } from "./projects-panel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/suite/suite-transfer", async (original) => ({
  ...(await original<typeof import("@/lib/suite/suite-transfer")>()),
  listSuiteTransfers: vi.fn(async () => ({ transfers: [] })),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a bad import link (#965)", () => {
  it("offers Home, since there is nothing to retry", () => {
    render(<ImportTransfer projectId="not-a-project" transferId="nope" userId="u1" />);
    expect(screen.getByRole("alert").textContent).toContain("This import link is invalid");
    const home = screen.getByRole("link", { name: "Go to Home" });
    expect(home.getAttribute("href")).toBe("/");
    // Drawn as a button, it takes the button's hover and press tint.
    expect(home.hasAttribute("data-state-control")).toBe(true);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("a project you can't open (#965)", () => {
  function fetchWith(status: number) {
    return vi.fn((path: string) => path.startsWith("/api/suite/projects?offset=")
      ? Promise.resolve(Response.json({ projects: [], nextOffset: null, previousOffset: null }))
      : Promise.resolve(new Response("{}", { status })));
  }

  it.each([403, 404])("says it may be gone or not yours on %i, and offers Home", async (status) => {
    vi.stubGlobal("fetch", fetchWith(status));
    render(<ProjectsPanel initialProjectId="project-77" />);
    const detail = within(screen.getByTestId("project-detail"));
    expect(await detail.findByText("Project not found")).toBeTruthy();
    expect(detail.getByText("It may have been deleted, or you may not have access.")).toBeTruthy();
    const home = detail.getByRole("link", { name: "Go to Home" });
    expect(home.getAttribute("href")).toBe("/");
    expect(home.hasAttribute("data-state-control")).toBe(true);
    expect(detail.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(detail.queryByText(/^Could not load this project\./)).toBeNull();
  });

  it("keeps Try again when the server fails", async () => {
    vi.stubGlobal("fetch", fetchWith(500));
    render(<ProjectsPanel initialProjectId="project-77" />);
    const detail = within(screen.getByTestId("project-detail"));
    expect(await detail.findByText("Could not load this project. The problem is on our side, not yours. Try again in a minute.")).toBeTruthy();
    expect(detail.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(detail.queryByText("Project not found")).toBeNull();
  });
});
