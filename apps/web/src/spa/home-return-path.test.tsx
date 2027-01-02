// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HomeRoute } from "./pages";
import { homeReturnPath } from "./home-return-path";

const id = "32000001-0000-4000-8000-000000000001";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it.each([
  ...["survey", "plot", "drive", "microsoft", "file"].map((source) => `/?importSource=${source}`),
  ...["security", "annotations", "connected", "connected-services", "sync", "nodes", "capture", "subscription", "privacy", "account", "notifications", "plan", "media", "company", "help"].map((tab) => `/?section=settings&tab=${tab}`),
  "/?section=templates", `/?section=templates&template=${id}`, `/?documentActions=${id}`,
])("preserves %s through the sign-in window over Home", (destination) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
  window.history.replaceState(null, "", destination + "&unrelated=drop");
  render(<HomeRoute user={null} oauthProviders={[]} />);
  // The way back rides in the sign-in window over Home, sign-in and create alike.
  const asked = () => new FormData(screen.getByLabelText("Email").closest("form")!).get("next");
  expect(asked()).toBe(destination);
  fireEvent.click(screen.getByRole("link", { name: "Create an account" }));
  expect(asked()).toBe(destination);
});

it("rejects arbitrary sources, settings tabs and menu identifiers", () => {
  for (const query of ["?section=settings&tab=unknown", "?importSource=//other.example",
    "?documentActions=delete", "?next=https://other.example", "?section=archive&importSource=drive"]) {
    expect(homeReturnPath(query)).toBeNull();
  }
  expect(homeReturnPath("?section=templates&template=not-a-uuid")).toBe("/?section=templates");
  expect(homeReturnPath("?project=p&doc=d")).toBe("/?project=p&doc=d");
  expect(homeReturnPath("?importSource=file", "project1")).toBe("/survey-projects/project1");
});
