// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthRoute, HomeRoute } from "./pages";
import { homeReturnPath } from "./home-return-path";

const id = "32000001-0000-4000-8000-000000000001";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it.each([
  ...["survey", "plot", "drive", "microsoft", "file"].map((source) => `/?importSource=${source}`),
  ...["annotations", "connected", "nodes", "capture", "subscription"].map((tab) => `/?section=settings&tab=${tab}`),
  "/?section=templates", `/?section=templates&template=${id}`, `/?documentActions=${id}`,
])("preserves %s through Home and the sign-in form", (destination) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
  window.history.replaceState(null, "", destination + "&unrelated=drop");
  const home = render(<HomeRoute user={null} />);
  const signIn = screen.getByRole("link", { name: "Sign in" });
  const create = screen.getByRole("link", { name: "Create account" });
  expect(new URL((create as HTMLAnchorElement).href).searchParams.get("next")).toBe(destination);
  fireEvent.click(signIn);
  expect(window.location.pathname).toBe("/auth");
  home.unmount();
  render(<AuthRoute oauthProviders={[]} />);
  const form = screen.getByLabelText("Email").closest("form")!;
  expect(new FormData(form).get("next")).toBe(destination);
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
