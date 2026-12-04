// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/auth";
import { HomeRoute } from "./pages";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("lets a guest whose link has ended reach sign in", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ kind: "guest-ended" })));
  render(<HomeRoute user={{ id: "guest", isGuest: true } as CurrentUser} />);

  expect(await screen.findByRole("heading", { name: "Your guest link has ended" })).toBeTruthy();
  const signIn = screen.getByRole("link", { name: "Sign in" });
  expect(signIn.getAttribute("href")).toBe("/auth");
  fireEvent.click(signIn);
  expect(window.location.pathname).toBe("/auth");
});
