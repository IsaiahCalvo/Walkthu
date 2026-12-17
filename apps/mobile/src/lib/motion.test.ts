import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
  Easing: { bezier: (...points: number[]) => ({ points }) },
  LayoutAnimation: {
    Types: { easeOut: "easeOut", easeInEaseOut: "easeInEaseOut" },
    Properties: { opacity: "opacity", scaleXY: "scaleXY" },
    configureNext: vi.fn(),
  },
}));

import { MOTION_COLLAPSE_MS, MOTION_SLIDE_MS, layoutGlideConfig, layoutKeyChanged, railGroupGlideConfig } from "./motion";

const here = resolve(fileURLToPath(import.meta.url), "..");
const source = (file: string) => readFileSync(resolve(here, file), "utf8");

describe("native layout glide (KAL-865)", () => {
  it("moves, fades in and fades out on the suite collapse time with an ease-out curve", () => {
    expect(MOTION_COLLAPSE_MS).toBe(300);
    expect(layoutGlideConfig()).toEqual({
      duration: 300,
      create: { type: "easeOut", property: "opacity" },
      update: { type: "easeOut" },
      delete: { type: "easeOut", property: "opacity" },
    });
  });

  it("opens and switches a rail tool group on Survey's 200ms ease in out, each tool growing from its slot", () => {
    expect(railGroupGlideConfig()).toEqual({
      duration: 200,
      create: { type: "easeInEaseOut", property: "scaleXY" },
      update: { type: "easeInEaseOut" },
      delete: { type: "easeInEaseOut", property: "scaleXY" },
    });
  });

  it("glides only on a change inside one group, never on the first layout or a sheet switch", () => {
    expect(layoutKeyChanged(null, { key: "a", group: "" })).toBe(false);
    expect(layoutKeyChanged({ key: "a", group: "" }, { key: "a", group: "" })).toBe(false);
    expect(layoutKeyChanged({ key: "a", group: "" }, { key: "b", group: "" })).toBe(true);
    expect(layoutKeyChanged({ key: "1", group: "node" }, { key: "2", group: "nodes" })).toBe(false);
    expect(layoutKeyChanged({ key: "n1:false", group: "node" }, { key: "n1:true", group: "node" })).toBe(true);
  });
});

describe("native sheets slide out before their Modal goes (KAL-865)", () => {
  it("the shared sheet reports its exit once it has slid away, and only if it was shown", () => {
    const ui = source("../components/ui.tsx");
    expect(ui).toContain("onExited?: () => void;");
    expect(ui).toMatch(/if \(!finished\) return;\s*drag\.setValue\(0\);\s*setMounted\(false\);\s*if \(wasShown\.current\) \{/);
    expect(ui).toMatch(/<Modal\s+visible=\{visible \|\| held\}\s+transparent\s+animationType="none"/);
    // What it opens next waits until the native Modal itself is gone (KAL-945).
    expect(ui).toContain("onDismiss={() => exit.dismissed()}");
    expect(ui).toContain("exit.wait(() => onExitedRef.current?.());");
    expect(MOTION_SLIDE_MS).toBe(200);
  });

  it("the dashboard menu and rename sheets, and the delete account sheet, keep their Modal through the slide", () => {
    const dashboard = source("../features/dashboard/DashboardScreen.tsx");
    const settings = source("../features/home/SettingsTab.tsx");
    for (const screen of [dashboard, settings]) {
      expect(screen).not.toContain("<Modal");
      expect(screen).toContain("<SheetModal");
    }
    // A menu row's action waits for the menu to fade away, so Rename never
    // presents a Modal over one that is still on screen.
    expect(dashboard).toContain("pendingMenuAction.current = () => runRowAction(action, doc, anchor);");
    expect(dashboard).toMatch(/onExited=\{\(\) => \{\s*const run = pendingMenuAction\.current;/);
  });

  it("the plan keeps its room below a found Node until the Node sheet has slid away", () => {
    const capture = source("../features/capture/CaptureScreen.tsx");
    expect(capture).toContain("focus={nodeSheetUp || nodeSheetLeaving ? planFocus : null}");
    expect(capture).toContain("onExited={() => setNodeSheetLeaving(false)}");
  });

  it("banners and inline errors glide instead of shoving what follows", () => {
    expect(source("../features/dashboard/DashboardScreen.tsx")).toContain('useLayoutGlide(syncBanner ?? "", reduceMotion);');
    expect(source("../features/home/TemplatesTab.tsx")).toContain('useLayoutGlide(`${offline}:${notice?.text ?? ""}:${shares.length}:${queue.length}`, reduceMotion, openId ?? "list");');
    expect(source("../features/home/SettingsTab.tsx")).toContain('useLayoutGlide(syncText ?? "", reduceMotion);');
    expect(source("../features/capture/CaptureScreen.tsx")).toContain('useLayoutGlide(sheetShape, reduceMotion, sheet ?? "");');
  });
});
