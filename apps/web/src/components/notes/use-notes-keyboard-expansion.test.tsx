// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useNotesKeyboardExpansion } from "./use-notes-keyboard-expansion";

afterEach(() => { cleanup(); document.body.replaceChildren(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function setup(coarse = true) {
  const viewport = Object.assign(new EventTarget(), { height: 688, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("innerHeight", 688);
  vi.stubGlobal("matchMedia", () => ({ matches: coarse }));
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
  vi.stubGlobal("cancelAnimationFrame", () => { frames.length = 0; });
  const host = document.createElement("div"), input = document.createElement("textarea");
  host.append(input); document.body.append(host);
  const hook = renderHook(({ active }) => useNotesKeyboardExpansion(host, active), { initialProps: { active: true } });
  const resize = (height: number) => act(() => {
    viewport.height = height; viewport.dispatchEvent(new Event("resize"));
    frames.splice(0).forEach(callback => callback(0));
  });
  return { host, input, hook, viewport, resize };
}

it("uses room above a landscape keyboard only for the focused Notes editor", () => {
  const { input, hook, resize } = setup();
  resize(266); expect(hook.result.current.expanded).toBe(false);
  act(() => input.focus()); resize(266); expect(hook.result.current.expanded).toBe(true);
  resize(550); expect(hook.result.current.expanded).toBe(false);
  expect(hook.result.current.restoreEditingFocus.current).toBe(false);
  expect(document.activeElement).toBe(input);
});

it("keeps keyboard focus through rotation and leaves the sheet mounted", () => {
  const { input, host, hook, resize } = setup();
  act(() => input.focus()); resize(266);
  expect(hook.result.current.expanded).toBe(true);
  vi.stubGlobal("innerHeight", 1048); resize(711);
  expect(hook.result.current.expanded).toBe(false);
  expect(hook.result.current.restoreEditingFocus.current).toBe(true);
  expect(input.parentElement).toBe(host);
});

it("does not reopen a dismissed expansion until the keyboard closes", () => {
  const { input, hook, resize } = setup();
  act(() => input.focus()); resize(266);
  act(() => hook.result.current.dismiss()); resize(280);
  expect(hook.result.current.expanded).toBe(false);
  resize(688); resize(266);
  expect(hook.result.current.expanded).toBe(true);
  hook.rerender({ active: false }); expect(hook.result.current.expanded).toBe(false);
});

it("leaves desktop viewport changes and native page zoom alone", () => {
  const { input, hook, resize, viewport } = setup(false);
  act(() => input.focus()); resize(266);
  expect(hook.result.current.expanded).toBe(false);
  vi.stubGlobal("matchMedia", () => ({ matches: true })); viewport.scale = 2; resize(250);
  expect(hook.result.current.expanded).toBe(false);
});
