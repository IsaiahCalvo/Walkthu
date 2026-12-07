// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectsPanel } from "./projects-panel";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn(async () => ({ transfers: [] })) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens the walkthrough under the original shared project ID", async () => {
  const projectId = "00000000-0000-4000-8000-000000000011";
  const walkId = "00000000-0000-4000-8000-000000000022";
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({
      projects: [{ id: projectId, name: "School fit-out" }],
      nextOffset: null,
      previousOffset: null,
    }))
    .mockResolvedValueOnce(Response.json({
      walks: [{ id: walkId, name: "Level one site walk" }],
      documents: [{ id: walkId, name: "Survey PDF", transferId: walkId }],
      drawings: [{ id: walkId, name: "Plot plan", hasCloudFile: true }, { id: "local", name: "Local plan", hasCloudFile: false }],
    }));
  vi.stubGlobal("fetch", fetch);
  render(<ProjectsPanel />);

  fireEvent.click(await screen.findByRole("button", { name: "School fit-out" }));
  const walk = await screen.findByRole("link", { name: "Level one site walk" });
  const plotRow = within(screen.getByText("Plot plan").closest("li")!);
  const plot = plotRow.getByRole("link", { name: "Open in Plot" });
  expect(walk.getAttribute("href")).toBe(`/survey-projects/${projectId}/walks/${walkId}`);
  expect(plot.getAttribute("href")).toBe(`https://plot.kalvoe.com/?project=${projectId}&job=${walkId}`);
  expect(screen.getByRole("link", { name: "Open in Survey" }).getAttribute("href"))
    .toBe(`https://survey.kalvoe.com/?project=${projectId}&doc=${walkId}`);
  expect(within(screen.getByRole("region", { name: "Survey documents" })).getByRole("link", { name: "Import into Walkthru" }).getAttribute("href"))
    .toBe(`/import?project=${projectId}&transfer=${walkId}`);
  expect(plotRow.getByRole("link", { name: "Import into Walkthru" }).getAttribute("href"))
    .toBe(`/import?project=${projectId}&plotJob=${walkId}`);
  const local = within(screen.getByText("Local plan").closest("li")!);
  expect(local.getByText("Saved locally in Plot — open in Plot to sync")).toBeTruthy();
  expect(local.queryByRole("link", { name: "Import into Walkthru" })).toBeNull();
  expect(fetch.mock.calls[1][0]).toBe(`/api/suite/projects?project=${projectId}`);
});

it("loads a linked project directly and marks the named Survey document", async () => {
  const project = { id: "project-55", name: "P12", role: "viewer" };
  const fetch = vi.fn().mockResolvedValue(Response.json({
    project, walks: [], drawings: [],
    documents: [{ id: "doc-1", name: "Level 1" }, { id: "doc-2", name: "Level 2" }],
  }));
  vi.stubGlobal("fetch", fetch);
  render(<ProjectsPanel initialProjectId={project.id} initialDocumentId="doc-2" />);
  expect(await screen.findByRole("heading", { name: "P12" })).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe("/api/suite/projects?project=project-55");
  expect(screen.getByText("Level 2").closest("li")?.getAttribute("aria-current")).toBe("true");
  expect(screen.getByText("Level 1").closest("li")?.hasAttribute("aria-current")).toBe(false);
  expect(screen.queryByRole("button", { name: "New document" })).toBeNull();
});

it("removes linked project and document parameters when returning to all projects", async () => {
  const originalUrl = window.location.href;
  window.history.replaceState(null, "", "/?project=project-55&doc=doc-2&keep=1#top");
  const project = { id: "project-55", name: "P12", role: "viewer" };
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ project, walks: [], drawings: [], documents: [] }))
    .mockResolvedValueOnce(Response.json({ projects: [project] })));

  try {
    render(<ProjectsPanel initialProjectId={project.id} initialDocumentId="doc-2" />);
    await screen.findByRole("heading", { name: "P12" });
    fireEvent.click(screen.getByRole("button", { name: "All projects" }));

    expect(await screen.findByRole("button", { name: "P12" })).toBeTruthy();
    expect(window.location.search).toBe("?keep=1&section=projects");
    expect(window.location.hash).toBe("#top");
  } finally {
    window.history.replaceState(null, "", originalUrl);
  }
});
