// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
      drawings: [{ id: walkId, name: "Plot plan" }],
    }));
  vi.stubGlobal("fetch", fetch);
  render(<ProjectsPanel />);

  fireEvent.click(await screen.findByRole("button", { name: "School fit-out" }));
  const walk = await screen.findByRole("link", { name: "Level one site walk" });
  const plot = screen.getByRole("link", { name: "Open in Plot" });
  expect(walk.getAttribute("href")).toBe(`/survey-projects/${projectId}/walks/${walkId}`);
  expect(plot.getAttribute("href")).toBe(`https://plot.kalvoe.com/?project=${projectId}&job=${walkId}`);
  expect(screen.getByRole("link", { name: "Open in Survey" }).getAttribute("href"))
    .toBe(`https://survey.kalvoe.com/?project=${projectId}&doc=${walkId}`);
  expect(screen.getByRole("link", { name: "Import to Walkthru" }).getAttribute("href"))
    .toBe(`/import?project=${projectId}&transfer=${walkId}`);
  expect(fetch.mock.calls[1][0]).toBe(`/api/suite/projects?project=${projectId}`);
});
