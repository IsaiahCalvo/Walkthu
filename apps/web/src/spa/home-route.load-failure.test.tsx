// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/auth";
import { HomeRoute } from "./pages";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers Try again when Home can't load, and loads again on a tap", async () => {
  const fetch = vi.fn(async () => Response.json({ kind: "guest-ended" }));
  fetch.mockResolvedValueOnce(new Response("", { status: 500 }));
  vi.stubGlobal("fetch", fetch);
  render(<HomeRoute user={{ id: "u1" } as CurrentUser} />);

  expect((await screen.findByRole("alert")).textContent).toBe("Could not load your documents.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Your guest link has ended" })).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(2);
});
