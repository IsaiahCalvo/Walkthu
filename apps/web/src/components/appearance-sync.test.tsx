// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { APPEARANCE_STORAGE_KEY, saveAppearance } from "@/lib/appearance";
import { AppearanceSync } from "./appearance-sync";

const shell = window as unknown as { __walkthruNativeShell?: unknown; ReactNativeWebView?: unknown };

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete shell.__walkthruNativeShell;
  delete shell.ReactNativeWebView;
});

it("tells the phone app the saved mode, and each change of it", () => {
  const told: string[] = [];
  shell.__walkthruNativeShell = { v: 1, session: null, recording: false };
  shell.ReactNativeWebView = { postMessage: (raw: string) => told.push(JSON.parse(raw).appearance) };
  window.localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");
  render(<AppearanceSync />);
  expect(told).toEqual(["light"]);
  act(() => saveAppearance("system"));
  expect(told).toEqual(["light", "system"]);
});
