// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectsPanel } from "./projects-panel";

vi.mock("@/lib/suite-transfer", async (original) => ({ ...(await original<object>()), listSuiteTransfers: async () => ({ transfers: [] }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("Back from Survey opens the project the person left, not the first one (Survey #2236)", async () => {
  window.history.replaceState({ homeProject: { id: "p2", name: "Second" } }, "");
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    asked.push(String(path));
    return Response.json(String(path).includes("project=")
      ? { project: { id: "p2", name: "Second" }, documents: [], walks: [], drawings: [] }
      : { projects: [{ id: "p1", name: "First" }, { id: "p2", name: "Second" }], nextOffset: null });
  }));
  render(<ProjectsPanel editableWalkIds={[]} />);
  await waitFor(() => expect(asked.some((path) => path.includes("project=p2"))).toBe(true));
  expect(asked.some((path) => path.includes("project=p1"))).toBe(false);
  expect((await screen.findAllByText("Second")).length).toBeGreaterThan(0);
});
