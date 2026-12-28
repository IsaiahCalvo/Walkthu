// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectAppFiles } from "./project-app-files";

afterEach(cleanup);

const project = { id: "p1", name: "Oak", role: "owner" };
const section = (sentFiles: "loading" | "failed" | "ready", onRetrySent = vi.fn()) => (
  <ProjectAppFiles app="Survey" title="Survey documents" files={[]} total={0} project={project}
    onExplain={() => {}} sentFiles={sentFiles} onRetrySent={onRetrySent} />
);

it("says there are none only once the files sent here are read", () => {
  const { rerender } = render(section("loading"));
  expect(screen.queryByText(/in this project yet/)).toBeNull();
  const retry = vi.fn();
  rerender(section("failed", retry));
  expect(screen.queryByText(/in this project yet/)).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Could not load the files sent from Survey.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledTimes(1);
  rerender(section("ready"));
  expect(screen.getByText("No Survey documents in this project yet.")).toBeTruthy();
});
