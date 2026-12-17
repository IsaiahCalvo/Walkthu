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
