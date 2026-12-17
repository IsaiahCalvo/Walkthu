import { expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Easing: { bezier: () => () => 0 } }));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {} }));
vi.mock("@/lib/motion", () => ({ useReduceMotion: () => false }));
vi.mock("./homeIcons", () => ({ HomeIcon: () => null }));

import { placeMenu } from "./popover";
import { MENU, MENU_MOTION } from "@/phoneLayout";

const screen = { width: 390, height: 844 };
const size = { width: 200, height: 300 };

it("hangs a menu under its button with Survey's gap, its edge on the button's", () => {
  const more = { x: 8, y: 200, width: 28, height: 28 };
  expect(placeMenu({ anchor: more, size, screen, align: "left", gap: MENU.gap })).toEqual({ left: 8, top: 234, up: false });
  const avatar = { x: 350, y: 54, width: 28, height: 28 };
  expect(placeMenu({ anchor: avatar, size, screen, align: "right", gap: MENU.gap })).toEqual({ left: 178, top: 88, up: false });
});

it("keeps 8px inside the screen and opens upward when there is no room below", () => {
  const low = { x: 300, y: 700, width: 28, height: 28 };
  const placed = placeMenu({ anchor: low, size, screen, align: "left", gap: 6, safeBottom: 34 });
  expect(placed).toEqual({ left: 182, top: 394, up: true });
  const tall = placeMenu({ anchor: { x: 8, y: 300, width: 28, height: 28 }, size: { width: 200, height: 900 }, screen, align: "left", gap: 6, safeTop: 47 });
  expect(tall.top).toBeGreaterThanOrEqual(55);
});

it("moves as Survey's menus do: 100ms in from 8px, 80ms out; the title menu 140ms both ways from 4px", () => {
  expect(MENU_MOTION).toEqual({ menu: { inMs: 100, outMs: 80, shift: 8 }, section: { inMs: 140, outMs: 140, shift: 4 } });
  expect(MENU.row).toBe(44);
});
