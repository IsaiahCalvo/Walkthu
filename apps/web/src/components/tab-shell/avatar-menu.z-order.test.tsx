// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

import { AvatarMenu } from "./avatar-menu";

// Walkthru #560: on a phone the user menu drops over the viewer toolbar,
// whose second row covered Settings. The menu must sit above the toolbar.

afterEach(cleanup);

function zOf(className: string): number {
  const match = /(?:^|\s)z-\[(\d+)\]/.exec(className);
  if (!match) throw new Error(`no z-[n] in "${className}"`);
  return Number(match[1]);
}

it("the user menu sits above the viewer toolbar", () => {
  render(<AvatarMenu user={{ id: "u1", email: "person@example.com", displayName: "Pat" }} />);
  fireEvent.click(screen.getByRole("button", { name: "User menu" }));
  const panel = screen.getByTestId("avatar-menu-panel");

  const toolbarSource = readFileSync(join(__dirname, "../viewer/viewer-toolbar.tsx"), "utf8");
  const toolbarClass = /className="(viewer-toolbar-bar [^"]*)"/.exec(toolbarSource)?.[1];
  expect(toolbarClass).toBeDefined();

  expect(zOf(panel.className)).toBeGreaterThan(zOf(toolbarClass!));
  // Dialogs (z-[200]) still cover it.
  expect(zOf(panel.className)).toBeLessThan(200);
});
