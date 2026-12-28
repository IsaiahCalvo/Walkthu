// @vitest-environment jsdom
// KAL-1017: someone taken off a project kept seeing it, files and all, until
// a reload. Survey tells them and takes it away (#2458).
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectsPanel } from "./projects-panel";
import { endedProjectMessage, findEndedProjects, SHARED_PROJECT_CHECK_MS, useSharedProjectWatch } from "./shared-project-watch";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn(async () => ({ transfers: [] })) }));

const own = { id: "p1", name: "Mine", role: "owner", creator: true };
const theirs = { id: "p2", name: "Hospital wing", role: "viewer", creator: false };

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "");
});

describe("a project someone was taken off", () => {
  it("counts only after two answers, and a failed answer changes nothing", async () => {
    const answers = [new Set<string>(), new Set(["p2"])];
    expect(await findEndedProjects([theirs], async () => answers.shift() ?? null)).toEqual([]);
    expect(await findEndedProjects([theirs], async () => null)).toEqual([]);
    expect(await findEndedProjects([theirs], async () => new Set())).toEqual([theirs]);
    expect(endedProjectMessage([theirs])).toBe("You no longer have access to Hospital wing.");
  });

  it("asks once a minute, about the shared ones only", async () => {
    vi.useFakeTimers();
    const read = vi.fn(async () => new Set<string>());
    const onEnded = vi.fn();
    function Watch({ projects }: { projects: typeof own[] }) {
      useSharedProjectWatch({ projects, enabled: true, onScreen: () => true, onEnded, read });
      return null;
    }
    const { rerender } = render(<Watch projects={[own]} />);
    await act(() => vi.advanceTimersByTimeAsync(SHARED_PROJECT_CHECK_MS));
    expect(read).not.toHaveBeenCalled();
    rerender(<Watch projects={[own, theirs]} />);
    await act(() => vi.advanceTimersByTimeAsync(SHARED_PROJECT_CHECK_MS));
    expect(read).toHaveBeenCalledWith(["p2"]);
    expect(onEnded).toHaveBeenCalledWith([theirs]);
  });

  it("does not draw the kept copy when the server says no", async () => {
    const files = { walks: [{ id: "w1", name: "Secret walk" }], documents: [], drawings: [] };
    window.localStorage.setItem("walkthru.home.projects.v1:u1:/api/suite/projects?project=p2", JSON.stringify(files));
    let listed = [theirs, own];
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      if (path.startsWith("/api/suite/projects?offset=")) return Response.json({ projects: listed, nextOffset: null, previousOffset: null });
      if (path.includes("project=p2")) {
        listed = [own];
        return new Response(null, { status: 403 });
      }
      return Response.json({ walks: [], documents: [], drawings: [], roles: {} });
    }));
    render(<ProjectsPanel userId="u1" documents={[]} />);
    expect(await screen.findByText("You no longer have access to Hospital wing.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hospital wing" })).toBeNull());
    expect(screen.queryByText("Secret walk")).toBeNull();
    expect(window.localStorage.getItem("walkthru.home.projects.v1:u1:/api/suite/projects?project=p2")).toBeNull();
  });
});
