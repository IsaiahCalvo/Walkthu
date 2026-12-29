// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SpaRouterProvider, usePathname } from "./navigation";
import { StaysHome } from "./router-context";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function Page({ seen }: { seen: string[] }) {
  seen.push(usePathname());
  return null;
}

it("keeps Home behind a walk when a closing menu tells the router the walk's address", () => {
  window.history.replaceState(null, "", "/");
  const behind: string[] = [];
  const front: string[] = [];
  render(
    <SpaRouterProvider>
      <StaysHome><Page seen={behind} /></StaysHome>
      <Page seen={front} />
    </SpaRouterProvider>,
  );
  // Home opens a walk with no word to the router, then a menu closes.
  window.history.pushState(null, "", "/walkthroughs/w1");
  act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
  expect(front.at(-1)).toBe("/walkthroughs/w1");
  expect(new Set(behind)).toEqual(new Set(["/"]));
});
