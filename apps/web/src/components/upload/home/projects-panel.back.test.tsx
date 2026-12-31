// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { forgetProjectUnderDocument } from "./project-under-document";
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

it("leaving a document comes back to the project it was opened from, as Survey's (KAL-1018)", async () => {
  window.history.replaceState(null, "", "/?section=projects");
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    asked.push(String(path));
    return Response.json(String(path).includes("project=")
      ? { project: { id: "p2", name: "Second" }, documents: [], walks: [], drawings: [] }
      : { projects: [{ id: "p1", name: "First" }, { id: "p2", name: "Second" }], nextOffset: null });
  }));
  const leaveFor = async (address: string) => {
    const view = render(<ProjectsPanel editableWalkIds={[]} />);
    (await screen.findAllByText("Second"))[0].closest("button")!.click();
    await waitFor(() => expect(asked.some((path) => path.includes("project=p2"))).toBe(true));
    window.history.pushState(null, "", address);
    view.unmount();
    window.history.pushState(null, "", "/?section=projects");
    asked.length = 0;
  };

  await leaveFor("/walkthroughs/w1");
  const back = render(<ProjectsPanel editableWalkIds={[]} />);
  await waitFor(() => expect(asked.some((path) => path.includes("project=p2"))).toBe(true));
  expect(asked.some((path) => path.includes("project=p1"))).toBe(false);
  back.unmount();

  // Another page of Home in between: the list, as a tab press shows it.
  await leaveFor("/walkthroughs/w1");
  forgetProjectUnderDocument();
  render(<ProjectsPanel editableWalkIds={[]} />);
  await waitFor(() => expect(asked.some((path) => path.includes("project=p1"))).toBe(true));
});
