// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { AuthRoute, HomeRoute } from "./pages";

type ShellWindow = Window & { __walkthruNativeShell?: unknown; ReactNativeWebView?: unknown };
const posted: unknown[] = [];

// The phone app with nobody signed in (KAL-992).
beforeEach(() => {
  posted.length = 0;
  (window as ShellWindow).__walkthruNativeShell = { v: 1, session: null, signIn: true };
  (window as ShellWindow).ReactNativeWebView = { postMessage: (m: string) => posted.push(JSON.parse(m)) };
});

afterEach(() => {
  cleanup();
  delete (window as ShellWindow).__walkthruNativeShell;
  delete (window as ShellWindow).ReactNativeWebView;
  window.history.replaceState(null, "", "/");
});

it("opens Home over the files on this phone, not the welcome page", async () => {
  render(<HomeRoute user={null} />);
  await waitFor(() => expect(window.location.pathname).toBe("/try"));
  expect(posted).toEqual([]);
});

it("sends a page that needs an account to the phone's sign-in, with the way back to it", async () => {
  window.history.replaceState(null, "", "/auth?next=%2Fwalkthroughs%2Fw1");
  render(<AuthRoute />);
  await waitFor(() => expect(window.location.pathname).toBe("/try"));
  expect(posted).toContainEqual({ v: 1, type: "sign-in", next: "/walkthroughs/w1" });
});
