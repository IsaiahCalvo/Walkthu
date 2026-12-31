// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SurveyProjectWalkRoute } from "./pages";

const go = vi.hoisted(() => vi.fn());
vi.mock("@/lib/web-runtime/navigation", async (original) => ({ ...(await original<object>()), navigateTo: go }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  go.mockClear();
});
const show = () => render(<SurveyProjectWalkRoute projectId="p1" walkthroughId="w1" />);

it("follows a walk that moved", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ movedTo: "/walkthroughs/w1" })));
  show();
  await waitFor(() => expect(go).toHaveBeenCalledWith("/walkthroughs/w1", { replace: true }));
});

it("says it couldn't load and tries again, and calls a walk gone only when the server says so", async () => {
  const fetch = vi.fn(async () => Response.json({ error: "Not found." }, { status: 404 }));
  fetch.mockResolvedValueOnce(Response.json({ error: "Could not load." }, { status: 503 }));
  fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  vi.stubGlobal("fetch", fetch);
  show();
  expect(await screen.findByText("Couldn’t load walkthrough")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /try again|retry/i }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  fireEvent.click(await screen.findByRole("button", { name: /try again|retry/i }));
  expect(await screen.findByText("This page isn’t here")).toBeTruthy();
});
