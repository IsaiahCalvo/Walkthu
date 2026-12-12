// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectsPanel } from "./projects-panel";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn(async () => ({ transfers: [] })) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(["stable", "nightly"] as const)("opens project documents from the %s channel under the original project ID", async (channel) => {
  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", channel);
  const nightly = channel === "nightly";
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
  render(<ProjectsPanel onFile={vi.fn()} />);

  fireEvent.click(await screen.findByRole("button", { name: "School fit-out" }));
  const walk = await screen.findByRole("link", { name: "Level one site walk" });
  const detail = within(screen.getByTestId("project-detail"));
  expect(detail.getByRole("link", { name: "Project details" }).getAttribute("href"))
    .toBe(`/survey-projects/${projectId}`);
  expect(detail.getByRole("button", { name: "New / Import in project" })).toBeTruthy();
  expect(detail.getByRole("button", { name: "Share / Members" })).toBeTruthy();
  const plotRow = within(screen.getByText("Plot plan").closest("li")!);
  const plot = plotRow.getByRole("link", { name: "Open in Plot" });
  expect(walk.getAttribute("href")).toBe(`/survey-projects/${projectId}/walks/${walkId}`);
  expect(plot.getAttribute("href")).toBe(`https://plot.kalvoe.com/?nightly=${nightly ? "1" : "0"}&project=${projectId}&job=${walkId}`);
  expect(screen.getByRole("link", { name: "Open in Survey" }).getAttribute("href"))
    .toBe(`https://${nightly ? "survey-nightly" : "survey"}.kalvoe.com/?project=${projectId}&doc=${walkId}`);
  expect(within(screen.getByRole("region", { name: "Survey documents" })).getByRole("link", { name: "Import into Walkthru" }).getAttribute("href"))
    .toBe(`/import?project=${projectId}&transfer=${walkId}`);
  expect(plotRow.getByRole("link", { name: "Import into Walkthru" }).getAttribute("href"))
    .toBe(`/import?project=${projectId}&plotJob=${walkId}`);
  const local = within(screen.getByText("Local plan").closest("li")!);
  expect(local.getByText("Saved locally in Plot — open in Plot to sync")).toBeTruthy();
  expect(local.queryByRole("link", { name: "Import into Walkthru" })).toBeNull();
  expect(fetch.mock.calls[1][0]).toBe(`/api/suite/projects?project=${projectId}`);

  fireEvent.change(detail.getByRole("searchbox", { name: "Search documents" }), { target: { value: "Plot plan" } });
  expect(detail.queryByText("Local plan")).toBeNull();
  expect(detail.queryByText("Level one site walk")).toBeNull();
  expect(detail.getByRole("link", { name: "Open in Plot" })).toBeTruthy();
});

const projectA = { id: "00000000-0000-4000-8000-0000000000a1", name: "School fit-out" };
const projectB = { id: "00000000-0000-4000-8000-0000000000b2", name: "Hospital wing", role: "viewer" };

function routeFetch(overrides: { list?: () => Promise<Response> } = {}) {
  return vi.fn((path: string) => {
    if (path.startsWith("/api/suite/projects?offset=")) {
      return overrides.list?.() ?? Promise.resolve(Response.json({
        projects: [projectA, projectB], nextOffset: null, previousOffset: null,
      }));
    }
    const id = new URL(path, "https://walkthru.test").searchParams.get("project");
    return Promise.resolve(Response.json({
      walks: [{ id: `${id}-walk`, name: id === projectA.id ? "Level one walk" : "Wing walk" }],
      documents: [],
      drawings: [],
    }));
  });
}

describe("Projects in two panes, as Survey's (KAL-907)", () => {
  it("lists the projects on the left and opens the first one on the right", async () => {
    vi.stubGlobal("fetch", routeFetch());
    render(<ProjectsPanel />);
    const detail = screen.getByTestId("project-detail");
    expect(await within(detail).findByRole("heading", { name: "School fit-out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "School fit-out" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByTestId("projects-count").textContent).toBe("2 projects");
    expect(within(detail).getByRole("button", { name: "New document in project" })).toBeTruthy();
    expect(await within(detail).findByRole("link", { name: "Level one walk" })).toBeTruthy();
    for (const title of ["Documents", "Survey documents", "Plot drawings"]) {
      expect(within(detail).getByRole("region", { name: title })).toBeTruthy();
    }
  });

  it("shows the project picked from the list", async () => {
    const fetch = routeFetch();
    vi.stubGlobal("fetch", fetch);
    render(<ProjectsPanel onFile={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Hospital wing" }));
    const detail = screen.getByTestId("project-detail");
    expect(within(detail).getByRole("heading", { name: "Hospital wing" })).toBeTruthy();
    expect(await within(detail).findByRole("link", { name: "Wing walk" })).toBeTruthy();
    expect(within(detail).queryByRole("button", { name: "New / Import in project" })).toBeNull();
    expect(fetch).toHaveBeenCalledWith(`/api/suite/projects?project=${projectB.id}`, expect.anything());
  });

  it("holds the list's room with grey rows while it loads, then says when it fails", async () => {
    let fail: (reason: unknown) => void = () => {};
    const fetch = routeFetch({ list: () => new Promise((_, reject) => { fail = reject; }) });
    vi.stubGlobal("fetch", fetch);
    render(<ProjectsPanel />);
    expect(screen.getAllByTestId("projects-placeholder").length).toBeGreaterThan(0);
    await act(async () => fail(new Error("offline")));
    expect(await screen.findByText("Could not load projects.")).toBeTruthy();
    fetch.mockImplementation(routeFetch());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Hospital wing" })).toBeTruthy();
  });

  it("drills in on a phone and goes back to the list", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
    }));
    vi.stubGlobal("fetch", routeFetch());
    render(<ProjectsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Hospital wing" }));
    const detail = screen.getByTestId("project-detail");
    expect(detail.className).not.toContain("max-md:hidden");
    expect(screen.getByRole("region", { name: "Project list" }).className).toContain("max-md:hidden");
    fireEvent.click(within(detail).getByRole("button", { name: "All projects" }));
    expect(screen.getByTestId("project-detail").className).toContain("max-md:hidden");
  });
});

describe("Projects opened from a link (?project=, ?doc=)", () => {
  const linked = { id: "project-55", name: "P12", role: "viewer" };

  function linkedFetch() {
    return vi.fn((path: string) => {
      if (path.startsWith("/api/suite/projects?offset=")) {
        return Promise.resolve(Response.json({ projects: [linked], nextOffset: null, previousOffset: null }));
      }
      return Promise.resolve(Response.json({
        project: linked, walks: [], drawings: [],
        documents: [{ id: "doc-1", name: "Level 1" }, { id: "doc-2", name: "Level 2" }],
      }));
    });
  }

  it("loads a linked project directly and marks the named Survey document", async () => {
    const fetch = linkedFetch();
    vi.stubGlobal("fetch", fetch);
    render(<ProjectsPanel initialProjectId={linked.id} initialDocumentId="doc-2" />);
    const detail = screen.getByTestId("project-detail");
    expect(await within(detail).findByRole("heading", { name: "P12" })).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/api/suite/projects?project=project-55", expect.anything());
    expect((await within(detail).findByText("Level 2")).closest("li")?.getAttribute("aria-current")).toBe("true");
    expect(within(detail).getByText("Level 1").closest("li")?.hasAttribute("aria-current")).toBe(false);
    expect(within(detail).queryByRole("button", { name: "New document in project" })).toBeNull();
  });

  it("removes linked project and document parameters when returning to all projects", async () => {
    const originalUrl = window.location.href;
    window.history.replaceState(null, "", "/?project=project-55&doc=doc-2&keep=1#top");
    vi.stubGlobal("fetch", linkedFetch());
    try {
      render(<ProjectsPanel initialProjectId={linked.id} initialDocumentId="doc-2" />);
      const detail = screen.getByTestId("project-detail");
      await within(detail).findByRole("heading", { name: "P12" });
      fireEvent.click(within(detail).getByRole("button", { name: "All projects" }));
      expect(await screen.findByRole("button", { name: "P12" })).toBeTruthy();
      expect(window.location.search).toBe("?keep=1&section=projects");
      expect(window.location.hash).toBe("#top");
    } finally {
      window.history.replaceState(null, "", originalUrl);
    }
  });
});

it("fills Last edited and Size from the project walk when Home has not loaded that document", async () => {
  const originalTimezone = process.env.TZ;
  process.env.TZ = "UTC";
  const projectId = "00000000-0000-4000-8000-000000000011";
  const walkId = "00000000-0000-4000-8000-000000000022";
  vi.stubGlobal("fetch", vi.fn((path: string) => {
    if (path.startsWith("/api/suite/projects?offset=")) {
      return Promise.resolve(Response.json({
        projects: [{ id: projectId, name: "School fit-out" }],
        nextOffset: null,
        previousOffset: null,
      }));
    }
    return Promise.resolve(Response.json({
      walks: [{
        id: walkId,
        name: "Older walk",
        updated_at: "2026-12-12T16:41:00Z",
        size_bytes: 3140,
      }],
      documents: [],
      drawings: [],
    }));
  }));
  try {
    render(<ProjectsPanel documents={[]} />);
    const row = await screen.findByRole("link", { name: "Older walk" });
    expect(row.querySelector(".home-col-edited")?.textContent).toContain("4:41 PM");
    expect(row.querySelector(".home-col-edited")?.textContent).toContain("Dec 12, 2026");
    expect(row.querySelector(".home-col-size")?.textContent).toBe("3.1 KB");
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

it("leads with your Survey documents in no project, opened by their own link", async () => {
  const docId = "00000000-0000-4000-8000-000000000033";
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({
      projects: [], nextOffset: null, previousOffset: null, looseSurveyCount: 1,
    }))
    .mockResolvedValueOnce(Response.json({
      project: { id: "survey-documents", name: "Survey documents", role: "loose" },
      walks: [], documents: [{ id: docId, name: "Loose plan" }], drawings: [],
    }));
  vi.stubGlobal("fetch", fetch);
  render(<ProjectsPanel onFile={vi.fn()} />);

  expect(fetch.mock.calls[0][0]).toBe("/api/suite/projects?offset=0&survey=1");
  expect(screen.queryByText("No projects yet.")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Survey documents" }));
  const detail = within(screen.getByTestId("project-detail"));
  expect(await detail.findByText("Loose plan")).toBeTruthy();
  expect(fetch.mock.calls[1][0]).toBe("/api/suite/projects?project=survey-documents");
  expect(detail.getByRole("link", { name: "Open in Survey" }).getAttribute("href"))
    .toBe(`https://survey.kalvoe.com/?docId=${docId}`);
  expect(detail.getByRole("button", { name: "Import PDF into Walkthru" })).toBeTruthy();
  expect(detail.queryByRole("region", { name: "Documents" })).toBeNull();
  expect(detail.queryByRole("region", { name: "Plot drawings" })).toBeNull();
  expect(detail.queryByRole("button", { name: "Share / Members" })).toBeNull();
  expect(detail.queryByRole("button", { name: "New / Import in project" })).toBeNull();
  expect(detail.queryByRole("link", { name: "Project details" })).toBeNull();
});
