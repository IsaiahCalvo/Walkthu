import { expect, it, vi } from "vitest";
vi.mock("react-native", () => ({}));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}) }));
vi.mock("@/theme", () => ({ fonts: {} }));
import { tabBarInsets } from "./TabBar";

it("clears rounded corners and the notch the way Survey's bar does (SH-26)", () => {
  // A Face ID phone upright: 34pt home bar, no side insets.
  expect(tabBarInsets({ left: 0, right: 0, bottom: 34 })).toEqual({ left: 8, right: 8, bottom: 31 });
  // Sideways: the notch side wins.
  expect(tabBarInsets({ left: 47, right: 47, bottom: 21 })).toEqual({ left: 47, right: 47, bottom: 18 });
  // A phone with a home button: nothing to clear.
  expect(tabBarInsets({ left: 0, right: 0, bottom: 0 })).toEqual({ left: 0, right: 0, bottom: 0 });
});

it("lays the bar out as Survey's iPhone shell does (90pt tall, buttons 8pt in, 35pt off the foot)", async () => {
  const { tabBarFrame } = await import("./TabBar");
  // Survey, measured in its Expo shell on a 402pt iPhone: the bar is
  // 56 + 34 tall, 4pt above the buttons, 4 + 31 below them, 8pt at each side.
  expect(tabBarFrame({ left: 0, right: 0, bottom: 34 })).toEqual({
    height: 90, paddingTop: 4, paddingBottom: 35, paddingLeft: 8, paddingRight: 8,
  });
  expect(tabBarFrame({ left: 0, right: 0, bottom: 0 })).toEqual({
    height: 56, paddingTop: 4, paddingBottom: 4, paddingLeft: 0, paddingRight: 0,
  });
});
