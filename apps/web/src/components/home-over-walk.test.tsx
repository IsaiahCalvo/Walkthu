// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, expect, it } from "vitest";
import { OverWalk, homeWindowOf, openHomeWindow, useHomeWindowAsked, type HomeWindow } from "./home-over-walk";

afterEach(cleanup);

it("knows which menu rows have a window of Home's", () => {
  expect(homeWindowOf("section=settings")).toBe("settings");
  expect(homeWindowOf("section=settings&tab=connected-services")).toBe("services");
  expect(homeWindowOf("section=templates")).toBeNull();
});

it("asks the Home behind the walk, and says so when there is none", () => {
  const asked: HomeWindow[] = [];
  function Home() {
    useHomeWindowAsked((which) => asked.push(which));
    return null;
  }
  expect(openHomeWindow("settings")).toBe(false);
  const home = render(<Home />);
  act(() => { expect(openHomeWindow("settings")).toBe(true); });
  expect(asked).toEqual(["settings"]);
  home.unmount();
  expect(openHomeWindow("services")).toBe(false);
});

it("draws the window outside the hidden Home only over a walk", () => {
  const page = (on: boolean) => <div data-testid="home"><OverWalk on={on}><p>Settings</p></OverWalk></div>;
  const view = render(page(true));
  expect(screen.getByTestId("home").contains(screen.getByText("Settings"))).toBe(false);
  view.rerender(page(false));
  expect(screen.getByTestId("home").contains(screen.getByText("Settings"))).toBe(true);
});
