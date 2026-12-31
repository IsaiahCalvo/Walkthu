// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectsPanel } from "./projects-panel";
import { stubPhoneMedia } from "@/test/phone-media";
import { resetBackLayersForTests } from "@/lib/back-layer";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn(async () => ({ transfers: [] })) }));

afterEach(() => {
  // A phone test's back layer must not take its history entry off during
  // the next test.
  resetBackLayersForTests();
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
  // A click opens a project's document, as Survey's; Ctrl or Cmd picks it.
  const walk = await screen.findByRole("button", { name: "Level one site walk" });
  const detail = within(screen.getByTestId("project-detail"));
  expect(detail.getByRole("button", { name: "New / Import in project" })).toBeTruthy();
  expect(detail.getByRole("button", { name: "Manage team" })).toBeTruthy();
  const plotRow = within(screen.getByText("Plot plan").closest("li")!);
  const plot = plotRow.getByRole("link", { name: "Open in Plot" });
  fireEvent.click(walk, { ctrlKey: true });
  expect(walk.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(walk, { ctrlKey: true });
  expect(walk.getAttribute("aria-pressed")).toBe("false");
  const before = window.location.href;
  fireEvent.click(walk);
  expect(window.location.pathname).toBe(`/survey-projects/${projectId}/walks/${walkId}`);
  window.history.replaceState(null, "", before);
  expect(plot.getAttribute("href")).toBe(`https://plot.kalvoe.com/?nightly=${nightly ? "1" : "0"}&project=${projectId}&job=${walkId}`);
  expect(screen.getByRole("link", { name: "Open in Survey" }).getAttribute("href"))
    .toBe(`https://${nightly ? "survey-nightly" : "survey"}.kalvoe.com/?project=${projectId}&doc=${walkId}`);
  expect(within(screen.getByRole("region", { name: "Survey documents" })).getByRole("link", { name: "Import" }).getAttribute("href"))
    .toBe(`/import?project=${projectId}&transfer=${walkId}`);
  expect(plotRow.getByRole("link", { name: "Import" }).getAttribute("href"))
    .toBe(`/import?project=${projectId}&plotJob=${walkId}`);
  const local = within(screen.getByText("Local plan").closest("li")!);
  const off = local.getByRole("button", { name: "Import" });
  expect(off.getAttribute("aria-disabled")).toBe("true");
  expect(off.getAttribute("data-tip")).toBe("This job’s file is not online. Open it in Plot to export it.");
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
    render(<ProjectsPanel onFile={vi.fn()} />);
    const detail = screen.getByTestId("project-detail");
    expect(await within(detail).findByRole("heading", { name: "School fit-out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "School fit-out" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByTestId("projects-count").textContent).toBe("2 projects");
    expect(within(detail).getByRole("button", { name: "New / Import in project" })).toBeTruthy();
    expect(await within(detail).findByRole("button", { name: "Level one walk" })).toBeTruthy();
    for (const title of ["Files", "Survey documents", "Plot drawings"]) {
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
    expect(await within(detail).findByRole("button", { name: "Wing walk" })).toBeTruthy();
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
    expect(await screen.findByText("Could not load projects. We can’t reach the server. Check your connection and try again.")).toBeTruthy();
    fetch.mockImplementation(routeFetch());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Hospital wing" })).toBeTruthy();
  });

  it("drills in on a phone and goes back to the list", async () => {
    stubPhoneMedia(true);
    vi.stubGlobal("fetch", routeFetch());
    render(<ProjectsPanel />);
    // One pane: the list alone until a tap drills in.
    expect(screen.getByTestId("project-detail").classList.contains("hidden")).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: "Hospital wing" }));
    const detail = screen.getByTestId("project-detail");
    expect(detail.classList.contains("hidden")).toBe(false);
    expect(screen.getByRole("region", { name: "Project list" }).classList.contains("hidden")).toBe(true);
    fireEvent.click(within(detail).getByRole("button", { name: "All projects" }));
    expect(screen.getByTestId("project-detail").classList.contains("hidden")).toBe(true);
  });

  it("shows one pane in a desktop window too narrow for two, and two in a wide one", async () => {
    stubPhoneMedia(false, { narrowDesk: true });
    vi.stubGlobal("fetch", routeFetch());
    const { unmount } = render(<ProjectsPanel />);
    await screen.findByRole("button", { name: "Hospital wing" });
    expect(screen.getByTestId("project-detail").classList.contains("hidden")).toBe(true);
    unmount();
    stubPhoneMedia(false);
    render(<ProjectsPanel />);
    await screen.findByRole("button", { name: "Hospital wing" });
    // Wide: the detail shows beside the list; only the phone's first-paint guard is on it.
    expect(screen.getByTestId("project-detail").classList.contains("hidden")).toBe(false);
    expect(screen.getByRole("region", { name: "Project list" }).classList.contains("hidden")).toBe(false);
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

it("leads with your Survey documents in no project, opened by their own link", async () => {
  const docId = "00000000-0000-4000-8000-000000000033";
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({
      projects: [], nextOffset: null, previousOffset: null, looseSurveyCount: 1,
    }))
    .mockResolvedValueOnce(Response.json({
      project: { id: "survey-documents", name: "No project", role: "loose" },
      walks: [], documents: [{ id: docId, name: "Loose plan" }], drawings: [],
    }));
  vi.stubGlobal("fetch", fetch);
  render(<ProjectsPanel onFile={vi.fn()} />);

  expect(fetch.mock.calls[0][0]).toBe("/api/suite/projects?offset=0&survey=1");
  expect(screen.queryByText("No projects yet.")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "No project" }));
  const detail = within(screen.getByTestId("project-detail"));
  expect(await detail.findByText("Loose plan")).toBeTruthy();
  expect(fetch.mock.calls[1][0]).toBe("/api/suite/projects?project=survey-documents");
  expect(detail.getByRole("link", { name: "Open in Survey" }).getAttribute("href"))
    .toBe(`https://survey.kalvoe.com/?docId=${docId}`);
  expect(detail.getByRole("button", { name: "Import" })).toBeTruthy();
  expect(detail.queryByRole("region", { name: "Files" })).toBeNull();
  expect(detail.queryByRole("region", { name: "Plot drawings" })).toBeNull();
  expect(detail.queryByRole("button", { name: "Manage team" })).toBeNull();
  expect(detail.queryByRole("button", { name: "New / Import in project" })).toBeNull();
  expect(detail.queryByRole("button", { name: "Project settings" })).toBeNull();
  expect(detail.queryByRole("tab", { name: "Photos" })).toBeNull();
});

describe("project name search", () => {
  it("finds a project off the current page and starts every search at the first match", async () => {
    const projects = [...Array.from({ length: 51 }, (_, i) => ({ id: "p" + i, name: "School " + i })), projectB];
    const fetch = vi.fn(async (path: string) => {
      const params = new URL(path, "https://walkthru.test").searchParams;
      if (params.has("project")) return Response.json({ walks: [], documents: [], drawings: [] });
      const offset = Number(params.get("offset"));
      const term = params.get("q") ?? "";
      const rows = projects.filter(({ name }) => name.toLowerCase().includes(term));
      return Response.json({
        projects: rows.slice(offset, offset + 50),
        nextOffset: rows.length > offset + 50 ? offset + 50 : null,
        previousOffset: offset ? 0 : null,
      });
    });
    vi.stubGlobal("fetch", fetch);
    render(<ProjectsPanel />);
    await screen.findByRole("button", { name: "School 0" });
    expect(screen.queryByRole("button", { name: "Hospital wing" })).toBeNull();
    const search = screen.getByRole("searchbox", { name: "Search projects" });
    fireEvent.change(search, { target: { value: " Hospital " } });
    await screen.findByRole("heading", { name: "Hospital wing" });
    expect(screen.getByTestId("projects-count").textContent).toBe("1 project");
    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "School 50" });
    fireEvent.change(search, { target: { value: " SCHOOL 0 " } });
    await screen.findByRole("heading", { name: "School 0" });
    expect(screen.queryByRole("button", { name: "Previous" })).toBeNull();
    fireEvent.change(search, { target: { value: "no such project" } });
    await screen.findByText("No projects match your search.");
    expect(screen.queryByText("No projects yet.")).toBeNull();
  });

  it("locally filters a complete list and shows only a matching project in the detail pane", async () => {
    const fetch = routeFetch();
    vi.stubGlobal("fetch", fetch);
    render(<ProjectsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Hospital wing" }));
    const search = screen.getByRole("searchbox", { name: "Search projects" });
    fireEvent.change(search, { target: { value: "o" } });
    expect(screen.getByRole("heading", { name: "Hospital wing" })).toBeTruthy();
    fireEvent.change(search, { target: { value: "  SCHOOL  " } });
    expect(screen.getByRole("heading", { name: "School fit-out" })).toBeTruthy();
    expect(screen.queryByText("Hospital wing")).toBeNull();
    await screen.findByRole("button", { name: "Level one walk" });
    expect(fetch.mock.calls.filter(([path]) => path.includes("offset="))).toHaveLength(1);
  });
});

describe("A kept copy without its lists (KAL-1001)", () => {
  const user = "00000000-0000-4000-8000-0000000000c3";
  const keep = (path: string, value: string) => window.localStorage.setItem(`walkthru.home.projects.v1:${user}:${path}`, value);
  afterEach(() => window.localStorage.clear());

  it("is passed over, and the fresh answer shows", async () => {
    keep("/api/suite/projects?offset=0&survey=1", "{}");
    keep(`/api/suite/projects?project=${projectA.id}`, "{}");
    vi.stubGlobal("fetch", routeFetch());
    render(<ProjectsPanel userId={user} onFile={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Level one walk" })).toBeTruthy();
  });

  it("an answer with no lists reads as a failed one", async () => {
    const good = routeFetch();
    vi.stubGlobal("fetch", vi.fn((path: string) => (path.includes("project=") ? Promise.resolve(Response.json({})) : good(path))));
    render(<ProjectsPanel userId={user} onFile={vi.fn()} />);
    const detail = await screen.findByTestId("project-detail");
    expect((await within(detail).findAllByRole("alert"))[0].textContent).toContain("Try again");
  });
});
